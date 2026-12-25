import { ads as adVendors } from "../filters/vendor-domains.json";
import editorial from "../filters/editorial.json";
import { network, resources, tier } from "./rules";
import { toDynamicRules } from "./filters";
import type { Settings, SiteSwitch } from "./state";
import { linkParams, privateKeys } from "./links";
import { within } from "./page";
type Rule = chrome.declarativeNetRequest.Rule;

// Common first-party CNAME-cloaking tracker subdomain prefixes (Adobe/Omniture,
// Eulerian, Pardot, Kameleoon, AT Internet, Marketo, Segment, telemetry/metrics).
const cnameCloakPrefixes = [
  "smetrics.",
  "metrics.",
  "omtrdc.",
  "eulerian.",
  "kameleoon.",
  "pardot.",
  "mktoweb.",
  "at-o.",
  "2o7.",
  "adobedtm.",
  "telemetry.",
  "beacon.",
  "pixel.",
  "analytics.",
  "track.",
  "tracker.",
  "collect.",
];

// Ad hosts that stay blocked on a site where the user turned tracker blocking off.
const adHosts = () =>
  [
    ...new Set([
      ...adVendors,
      ...(editorial as { category: string; host?: string; domains?: string[] }[])
        .filter((e) => e.category === "ads")
        .flatMap((e) => e.domains || (e.host ? [e.host] : [])),
    ]),
  ].sort();

/** Newer Chrome versions can limit a rule by the site in the address bar. */
const byTopSite=()=>typeof chrome==="undefined"||Number(/Chrom(?:e|ium)\/(\d+)/.exec(globalThis.navigator?.userAgent||"")?.[1])>=145;
/** Sites where the user switched ad blocking off, for now or for good. */
export const adsOffSites=(s:Settings)=>[...new Set([
  ...Object.entries(s.websiteRules||{}).filter(([,r])=>r.level==="Off").map(([h])=>h),
  ...Object.entries(s.relaxed||{}).filter(([,t])=>t>Date.now()).map(([h])=>h)])].sort();
/**
 * An "$important" ad filter beats every exception, also the one for a site without ad
 * blocking. Write the same filter again as an exception that applies on such sites only.
 */
export function withoutFirm(sites:string[],firm:Rule["condition"][],top=byTopSite()){
  const out:Omit<Rule,"id">[]=[];
  for(const c of sites.length?firm:[]){
    const from=c.initiatorDomains;
    // The more specific name of each pair is where both apply.
    const both=from?[...new Set(from.flatMap(a=>sites.flatMap(b=>within(a,b)?[a]:within(b,a)?[b]:[])))].sort():sites;
    if(both.length)out.push({priority:tier.siteTrackersOff-1,action:{type:"allow"},condition:top&&!from?{...c,topDomains:sites}:{...c,initiatorDomains:both}} as Omit<Rule,"id">);
  }
  return out;
}

export function plan(s: Settings) {
  const ads=adsOffSites(s);
  const trackers=Object.entries(s.websiteRules||{}).filter(([,r])=>!r.trackers).map(([h])=>h);
  const quiet=Object.entries(s.websiteRules||{}).filter(([,r])=>!r.analysis||r.level==="Low").map(([h])=>h);
  const open=Object.entries(s.websiteRules||{}).filter(([,r])=>r.identity===false).map(([h])=>h);
  const withSwitch=(name:SiteSwitch)=>Object.entries(s.websiteRules||{}).filter(([,r])=>r.block?.includes(name)).map(([h])=>h);
  const top=byTopSite();
  const exclude=(list:string[])=>list.length?{[top?"excludedTopDomains":"excludedInitiatorDomains"]:[...new Set(list)].sort()}:{};
  const only=(list:string[])=>({[top?"topDomains":"initiatorDomains"]:[...new Set(list)].sort()});
  const enabled = s.on ? [...network.filter((c) => s.categories.includes(c)), ...(s.harmful ? ["harmful"] : []), ...s.lists.map((x) => "list-" + x)] : [];
  const dynamic: Rule[] = [];
  if (s.on) {
    // Third parties do not need the exact model and version of a device.
    if(s.categories.includes("trackers")&&!s.identity)dynamic.push({id:60001,priority:tier.identity,action:{type:"modifyHeaders",requestHeaders:["sec-ch-ua-model","sec-ch-ua-platform-version","sec-ch-ua-full-version-list","sec-ch-ua-arch","sec-ch-ua-bitness"].map(header=>({header,operation:"remove"}))},condition:{domainType:"thirdParty",resourceTypes:resources}} as Rule)
    if (s.identity) {
      dynamic.push({
        id: 60000,
        priority: tier.identity,
        action: {
          type: "modifyHeaders",
          requestHeaders: [
            "cookie",
            "referer",
            "sec-ch-ua-model",
            "sec-ch-ua-platform-version",
            "sec-ch-ua-full-version-list",
            "sec-ch-ua-arch",
            "sec-ch-ua-bitness",
          ].map((header) => ({
            header,
            operation: "remove",
          })),
          responseHeaders: [{ header: "set-cookie", operation: "remove" }],
        },
        condition: { domainType: "thirdParty", resourceTypes: resources, ...exclude(open) },
      } as Rule);

      // CNAME Cloaking Defense (IDs 60100..60149): strips cookies, referrers, and
      // Set-Cookie on first-party subresources routed through known CNAME-cloaked
      // tracker subdomains without breaking main_frame navigation.
      let cnameId = 60100;
      const subTypes = ["script", "xmlhttprequest", "image", "ping", "sub_frame"];
      for (const prefix of cnameCloakPrefixes) {
        dynamic.push({
          id: cnameId++,
          priority: tier.identity,
          action: {
            type: "modifyHeaders",
            requestHeaders: [
              "cookie",
              "referer",
              "sec-ch-ua-model",
              "sec-ch-ua-platform-version",
              "sec-ch-ua-full-version-list",
            ].map((header) => ({
              header,
              operation: "remove",
            })),
            responseHeaders: [{ header: "set-cookie", operation: "remove" }],
          },
          condition: {
            domainType: "firstParty",
            urlFilter: "||" + prefix,
            resourceTypes: subTypes,
            ...exclude(open),
          },
        } as Rule);
      }
    }
    if (s.analysis && s.categories.includes("ads") && s.categories.includes("trackers")) {
      // Require a cross-site request, collection endpoint, identifying parameter and matching transport.
      // Short native URL filters avoid Chromium's per-regex compilation budget while staying in 61000..61999.
      let id = 61000;
      const imagePaths = new Set([
        "pixel",
        "pixel.gif",
        "pixel.png",
        "beacon",
        "impression",
      ]);
      const paths = [
        "pixel",
        "pixel.gif",
        "pixel.png",
        "beacon",
        "impression",
        "collect",
        "telemetry",
        "track",
        "events",
        "metrics",
        "analytics",
        "pageview",
      ];
      const keys = [
        "visitor_id",
        "user_id",
        "device_id",
        "client_id",
        "advertising_id",
        "fingerprint",
        "session_id",
        "anonymous_id",
        "distinct_id",
        "tracking_id",
      ];
      for (const path of paths) {
        const resourceTypes = imagePaths.has(path)
          ? ["image", "ping", "xmlhttprequest"]
          : ["ping", "xmlhttprequest"];
        for (const key of keys) {
          for (const prefix of ["?", "?*&"]) {
            dynamic.push({
              id: id++,
              priority: tier.ads,
              action: { type: "block" },
              condition: {
                domainType: "thirdParty",
                ...exclude([...quiet,...ads,...trackers]),
                urlFilter: "/" + path + prefix + key + "=",
                resourceTypes,
              },
            } as Rule);
          }
        }
      }
    }
    // Per-site choices and withdrawn hosts are allow rules above the static lists.
    // The lists themselves never change, so a site exception applies at once.
    const allow = (id: number, priority: number, condition: object) =>
      dynamic.push({ id, priority, action: { type: "allow" }, condition } as Rule);
    if (ads.length && s.categories.includes("ads"))
      allow(51000, tier.siteAdsOff, only(ads));
    if (trackers.length) {
      allow(51001, tier.siteTrackersOff, {
        ...only(trackers),
        excludedRequestDomains: adHosts(),
      });
      const both = trackers.filter((h) => ads.includes(h));
      if (both.length) allow(51002, tier.siteTrackersOff, only(both));
    }
    // "harmful" opens a warning for a listed page. The user can open such a site anyway.
    const fine = [...new Set([...s.unblockedSites, ...s.trusted])].sort();
    if (s.harmful && fine.length)
      dynamic.push({ id: 51010, priority: tier.trusted, action: { type: "allow" }, condition: { requestDomains: fine, resourceTypes: ["main_frame"] } } as Rule);
    if (s.linkCleaner) {
      // Clean the address before the request leaves, wherever the link came from. A
      // signed address breaks when any part changes, so those stay as they are.
      const skip = [...s.trusted, ...Object.entries(s.websiteRules).filter(([, r]) => r.clean === false).map(([h]) => h)].sort();
      dynamic.push({
        id: 60050,
        priority: tier.links,
        action: { type: "redirect", redirect: { transform: { queryTransform: { removeParams: linkParams } } } },
        condition: { resourceTypes: ["main_frame"], ...(skip.length ? { excludedRequestDomains: skip } : {}) },
      } as Rule);
      // "^" is the "?" or "&" before the name.
      privateKeys.forEach((key, i) => dynamic.push({ id: 60070 + i, priority: tier.links + 1, action: { type: "allow" }, condition: { urlFilter: "^" + key + "=", resourceTypes: ["main_frame"] } } as Rule));
    }
    if (s.signals)
      dynamic.push({
        id: 60060,
        priority: tier.identity,
        action: { type: "modifyHeaders", requestHeaders: [{ header: "Sec-GPC", operation: "set", value: "1" }] },
        condition: { resourceTypes: ["main_frame", ...resources] },
      } as Rule);
    // The user's own choices for one site beat every list and every list exception.
    const refuse = (id: number, sites: string[], condition: object, action: object = { type: "block" }) => {
      if (sites.length) dynamic.push({ id, priority: tier.siteSwitch, action, condition } as Rule);
    };
    const noScripts = withSwitch("scripts");
    refuse(52000, noScripts, { ...only(noScripts), resourceTypes: ["script"] });
    refuse(52001, noScripts, { requestDomains: noScripts.sort(), resourceTypes: ["main_frame", "sub_frame"] }, {
      type: "modifyHeaders",
      responseHeaders: [{ header: "content-security-policy", operation: "append", value: "script-src 'none'" }],
    });
    refuse(52002, withSwitch("outside"), { ...only(withSwitch("outside")), domainType: "thirdParty", resourceTypes: ["script"] });
    refuse(52003, withSwitch("frames"), { ...only(withSwitch("frames")), domainType: "thirdParty", resourceTypes: ["sub_frame"] });
    refuse(52004, withSwitch("fonts"), { ...only(withSwitch("fonts")), resourceTypes: ["font"] });
    refuse(52005, withSwitch("media"), { ...only(withSwitch("media")), resourceTypes: ["media"] });
    if(s.categories.includes("ads")){
      const high=Object.entries(s.websiteRules).filter(([,r])=>r.level==="High").map(([h])=>h);
      const except=Object.entries(s.websiteRules).filter(([,r])=>r.level!=="High"&&r.level!=="Default").map(([h])=>h);
      if(s.adLevel==="High"||high.length)dynamic.push({id:62200,priority:tier.ads,action:{type:"block"},condition:{
        requestDomains:["ads.pubmatic.com","ads.stickyadstv.com","ads.adaptv.advertising.com","ads.spotxchange.com","ads.rubiconproject.com"],
        domainType:"thirdParty",resourceTypes:["media","xmlhttprequest","script","sub_frame"],
        ...(s.adLevel==="High"?{}:{[top?"topDomains":"initiatorDomains"]:high}),...exclude([...ads,...except])}} as Rule)
    }
    if (s.myFilters) dynamic.push(...toDynamicRules(s.myFilters));
    s.custom.forEach((r, i) =>
      dynamic.push({
        id: (r.allow ? 42000 : 40000) + i,
        priority: r.allow ? tier.customAllow : tier.customBlock,
        action: {
          type: (r.allow
            ? "allow"
            : "block") as chrome.declarativeNetRequest.RuleActionType,
        },
        condition: {
          requestDomains: [r.host],
          resourceTypes:
            resources as chrome.declarativeNetRequest.ResourceType[],
        },
      }),
    );
    if (s.trusted.length)
      dynamic.push({
        id: 50000,
        priority: tier.trusted,
        action: {
          type: "allow" as chrome.declarativeNetRequest.RuleActionType,
        },
        condition: {
          [top?"topDomains":"initiatorDomains"]: s.trusted,
          resourceTypes:
            resources as chrome.declarativeNetRequest.ResourceType[],
        },
      });
  }
  return { enabled, dynamic };
}
function canonical(value: any): string {
  if (Array.isArray(value))
    return "[" + value.map(canonical).sort().join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .filter((k) => value[k] != null) // Firefox lists every unused field as null.
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(value[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
/** Rules from list updates and added lists start here. live.ts owns them. */
export const firstListRule = 100_000;
export async function reconcile(
  s: Settings,
  dnr = chrome.declarativeNetRequest,
) {
  const goal = plan(s);
  // A list without network filters has no rule set in the manifest.
  const packaged = globalThis.chrome?.runtime?.getManifest?.()?.declarative_net_request?.rule_resources?.map((x) => x.id);
  if (packaged) goal.enabled = goal.enabled.filter((x) => packaged.includes(x));
  // One pattern that Chrome refuses would undo the whole update, so ask first.
  if (dnr.isRegexSupported) {
    const checked = await Promise.all(goal.dynamic.map(async (r) => !r.condition.regexFilter ||
      (await dnr.isRegexSupported({ regex: r.condition.regexFilter, isCaseSensitive: r.condition.isUrlFilterCaseSensitive })).isSupported));
    goal.dynamic = goal.dynamic.filter((_, i) => checked[i]);
  }
  const mine = async () => (await dnr.getDynamicRules()).filter((r) => r.id < firstListRule);
  const [current, old] = await Promise.all([dnr.getEnabledRulesets(), mine()]);
  const disable = current.filter((c) => !goal.enabled.includes(c)),
    enable = goal.enabled.filter((c) => !current.includes(c));
  // Send only the rules that changed. Most calls change nothing and stop here.
  const before = new Map(old.map((r) => [r.id, canonical(r)]));
  const after = new Map(goal.dynamic.map((r) => [r.id, canonical(r)]));
  const removeRuleIds = [...before.keys()].filter((id) => after.get(id) !== before.get(id));
  const addRules = goal.dynamic.filter((r) => before.get(r.id) !== after.get(r.id));
  const lists = disable.length || enable.length,
    rules = removeRuleIds.length || addRules.length;
  if (!lists && !rules) return goal;
  if (lists)
    await dnr.updateEnabledRulesets({
      disableRulesetIds: disable,
      enableRulesetIds: enable,
    });
  if (rules) await dnr.updateDynamicRules({ removeRuleIds, addRules });
  const [enabled, dynamic] = await Promise.all([
    dnr.getEnabledRulesets(),
    mine(),
  ]);
  if (
    canonical(enabled) !== canonical(goal.enabled) ||
    canonical(dynamic) !== canonical(goal.dynamic)
  )
    throw Error("The browser could not confirm the filters. Retry the change.");
  return goal;
}
