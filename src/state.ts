import { getDomain } from "tldts";
import { MAX_FILTER_TEXT, parseFilters } from "./filters";
import { categories } from "./rules";
import { extraIds, highLists } from "./lists";
import { isAnalysisLevel, type AnalysisLevel } from "./analysisLevel";
/** What a user can refuse on one site, whatever the filter lists say. */
export const siteSwitches=["popups","scripts","outside","frames","fonts","media"] as const;
export type SiteSwitch=(typeof siteSwitches)[number];
export type WebRule={level:"Default"|"Off"|"Low"|"Medium"|"High"; trackers:boolean; analysis:boolean; clean?:boolean; identity?:boolean; block?:SiteSwitch[]};
/** A filter list that the user added by address. */
export type Source={url:string;title:string;on:boolean};
const MAX_SOURCES=10;
const plainRule=(r:WebRule)=>r.level==="Default"&&r.trackers&&r.analysis&&r.clean!==false&&r.identity!==false&&!r.block?.length;
export const presetIds=["youtube","twitch","reddit","instagram","facebook","x","spotify"];
export function validateSites(value:unknown){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length>100)throw Error("Keep up to 100 website rules.");
 const out:Record<string,WebRule>={};
 for(const [h,v] of Object.entries(value)){
 if(hostname(h)!==h||!["Default","Off","Low","Medium","High"].includes(v?.level)||typeof v.trackers!=="boolean"||typeof v.analysis!=="boolean")throw Error("Invalid website rule.");
 if(Object.keys(out).some(k=>covers(k,h)||covers(h,k)))throw Error("Edit the overlapping parent or subdomain first.");
 if(v.block!==undefined&&(!Array.isArray(v.block)||v.block.some((x:SiteSwitch)=>!siteSwitches.includes(x))))throw Error("Invalid website rule.");
 out[h]={level:v.level,trackers:v.trackers,analysis:v.analysis,...(v.clean===false?{clean:false}:{}),...(v.identity===false?{identity:false}:{}),
  ...(v.block?.length?{block:siteSwitches.filter(x=>v.block.includes(x))}:{})}
 }
 return out
}
export type Settings = {
  websiteRules:Record<string,WebRule>;
  disabledPresets:string[];
  relaxed:Record<string,number>;
  /** Optional lists that are on. See lists.js. */
  lists:string[];
  sources:Source[];
  /** Tell sites not to sell data, and switch off Chrome's own ad topics. */
  signals:boolean;
  /** Show the number of blocked requests on the toolbar icon. */
  badge:boolean;
  adLevel: "Low" | "Medium" | "High";
  analysis: boolean;
  analysisLevel: AnalysisLevel;
  linkCleaner: boolean;
  harmful: boolean;
  accent: string;
  identity: boolean;
  schema: 1;
  on: boolean;
  adPause?: number;
  pauseUntil: number;
  categories: string[];
  trusted: string[];
  blockedSites: string[];
  unblockedSites: string[];
  custom: { host: string; allow: boolean }[];
  myFilters: string;
  theme: string;
  reduced: boolean;
  logging: boolean;
  history: string[];
  automatic: boolean;
  checked: string;
  error: string;
  revision: string;
  date: string;
};
export const defaults: Settings = {websiteRules:{},disabledPresets:[],relaxed:{},
  lists: [],
  sources: [],
  signals: true,
  badge: true,
  adLevel: "Medium",
  analysis: false,
  analysisLevel: "Medium",
  linkCleaner: true,
  harmful: true,
  accent: "#2455c7",
  identity: false,
  schema: 1,
  on: true,
  pauseUntil: 0,
  categories: categories.filter((c) => c !== "annoyances"),
  trusted: [],
  blockedSites: [],
  unblockedSites: [],
  custom: [],
  myFilters: "",
  theme: "system",
  reduced: false,
  logging: false,
  history: [],
  automatic: true,
  checked: "",
  error: "",
  revision: "",
  date: "",
};
export function migrate(raw?: Partial<Settings>): Settings {
  const level =
    raw?.adLevel ??
    (raw?.categories?.includes("annoyances")
      ? "High"
      : raw?.categories?.includes("ads") && !raw.categories.includes("cosmetic")
        ? "Low"
        : "Medium");
  // Keep known settings only, so a removed one does not stay in storage for ever.
  const known = Object.fromEntries(Object.entries(raw || {}).filter(([k]) => k in defaults || k === "adPause"));
  return {
    ...structuredClone(defaults),
    ...known,
    // Fixes for broken sites and known malware hosts have no switch of their own.
    categories: raw?.categories ? categories.filter((c) => c === "compatibility" || c === "malvertising" || raw.categories!.includes(c)) : [...defaults.categories],
    lists: raw?.lists ? raw.lists.filter((x) => extraIds.includes(x)) : level === "High" ? ["cookies", ...highLists] : [],
    adLevel: level,
    analysisLevel: isAnalysisLevel(raw?.analysisLevel)
      ? raw.analysisLevel
      : "Medium",
    schema: 1,
  };
}
export function hostname(value: string) {
  const h = value.trim().toLowerCase().replace(/\.$/, "");
  if (
    h.length > 253 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(h) ||
    !getDomain(h, { allowPrivateDomains: true })
  )
    throw Error("Enter a full hostname, such as news.example.com.");
  return h;
}
export function hostFromEntry(value: string) {
  const text = value.trim();
  if (!/^https?:\/\//i.test(text)) return hostname(text);
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw Error("Enter a valid website address.");
  }
  if (url.username || url.password)
    throw Error("Remove credentials from the website address.");
  return hostname(url.hostname);
}
export const covers = (parent: string, child: string) =>
  child === parent || child.endsWith("." + parent);
export function effective(s:Settings):Settings {
 return s.adPause===-1 || (s.adPause||0)>Date.now()
 ? {...s,analysis:false,lists:s.lists.filter(id=>id==="cookies"||id==="ai"),categories:s.categories.filter(c=>!["ads","cosmetic","annoyances"].includes(c))}
 : s;
}
export function change(s: Settings, m: any): Settings {
  const next = structuredClone(s);
  switch (m.kind) {
    case "websiteRule":{
      const host=hostname(m.host),rules={...s.websiteRules}
      if(m.value)rules[host]=m.value;else delete rules[host]
      next.websiteRules=validateSites(rules)
      next.relaxed={...s.relaxed};delete next.relaxed[host];break
    }
    case "relax":{
      const host=hostname(m.host);next.relaxed={...s.relaxed};
      if(m.value)next.relaxed[host]=Date.now()+600000;else delete next.relaxed[host];
      if(Object.keys(next.relaxed).length>100)throw Error("Too many temporary exceptions.");break
    }
    case "expireRules":
      next.relaxed=Object.fromEntries(Object.entries(s.relaxed).filter(([,at])=>at>Date.now()));break
    case "preset":
      if(!presetIds.includes(m.name))throw Error("Unknown preset.")
      next.disabledPresets=s.disabledPresets.filter(k=>k!==m.name)
      if(!m.value)next.disabledPresets.push(m.name);break
    case "siteSwitch":{
      if(!siteSwitches.includes(m.name))throw Error("Unknown site control.")
      const host=hostname(m.host).replace(/^www\./,"")
      // Change the rule that already covers this address, so rules never overlap.
      const at=Object.keys(s.websiteRules).find(k=>covers(k,host))||host
      const rule:WebRule=s.websiteRules[at]||{level:"Default",trackers:true,analysis:true}
      const block=siteSwitches.filter(x=>x===m.name?!!m.value:rule.block?.includes(x))
      const rules={...s.websiteRules,[at]:{...rule,block}}
      if(plainRule(rules[at]))delete rules[at]
      next.websiteRules=validateSites(rules);break
    }
    case "list":
      if(!extraIds.includes(m.name))throw Error("Unknown filter list.")
      next.lists=extraIds.filter(x=>x===m.name?!!m.value:s.lists.includes(x));break
    case "source":{
      let url:URL
      try{url=new URL(String(m.url).trim())}catch{throw Error("Enter the full address of a filter list.")}
      if(url.protocol!=="https:"||url.username||url.password)throw Error("A filter list address must start with https://.")
      const rest=s.sources.filter(x=>x.url!==url.href)
      if(m.value===false){next.sources=rest;break}
      const old=s.sources.find(x=>x.url===url.href)
      if(!old&&rest.length>=MAX_SOURCES)throw Error("Keep up to "+MAX_SOURCES+" added lists.")
      const item={url:url.href,title:String(m.title||old?.title||url.hostname).slice(0,80),on:m.on??old?.on??true}
      next.sources=old?s.sources.map(x=>x===old?item:x):[...rest,item];break
    }
    case "addFilter":{
      const line=String(m.value||"").trim()
      if(!line||/[\r\n]/.test(line)||line.startsWith("!"))throw Error("Add one filter at a time.")
      const problem=parseFilters(line).problems[0]
      if(problem)throw Error(problem.error)
      const lines=s.myFilters.split("\n")
      if(!lines.includes(line)){
        next.myFilters=(s.myFilters.trimEnd()+"\n"+line+"\n").trimStart()
        if(next.myFilters.length>MAX_FILTER_TEXT)throw Error("Custom filters must be under 100 KB.")
      }
      break
    }
    case "removeFilter":
      next.myFilters=s.myFilters.split("\n").filter(x=>x.trim()!==String(m.value||"").trim()).join("\n");break
    case "accent":
      if (!/^#[a-f0-9]{6}$/i.test(m.value))
        throw Error("Choose a six-digit hex color.");
      next.accent = m.value.toLowerCase();
      break;
    case "myFilters":
      if (typeof m.value !== "string")
        throw Error("Custom filters must be text.");
      if (m.value.length > MAX_FILTER_TEXT)
        throw Error("Custom filters must be under 100 KB.");
      next.myFilters = m.value.replace(/\r\n/g, "\n");
      break;
    case "linkCleaner":
      next.linkCleaner = !!m.value;
      break;
    case "analysisLevel":
      if (!isAnalysisLevel(m.value)) throw Error("Unknown analysis level");
      next.analysisLevel = m.value;
      break;
    case "adLevel":
      if (!["Low", "Medium", "High"].includes(m.value))
        throw Error("Choose an Ad Block level.");
      next.adLevel = m.value;
      // High brings two more lists. Leaving High takes the same two away again.
      if (m.value === "High") next.lists = extraIds.filter((x) => highLists.includes(x) || s.lists.includes(x));
      else if (s.adLevel === "High") next.lists = s.lists.filter((x) => !highLists.includes(x));
      if (s.categories.includes("ads"))
        next.categories = categories.filter((c) =>
          c === "cosmetic"
            ? m.value !== "Low"
            : c === "annoyances"
              ? m.value === "High"
              : s.categories.includes(c),
        );
      break;
    case "analysis":
      if (m.value && !s.categories.includes("ads"))
        throw Error("Turn on Ad Block first.");
      next.analysis = !!m.value;
      break;
    case "harmful":
      next.harmful = !!m.value;
      break;
    case "identity":
      next.identity = !!m.value;
      break;
    case "group": {
      const group =
        m.name === "ads"
          ? ["ads", "cosmetic", "annoyances"]
          : m.name === "trackers"
            ? ["trackers", "privacy","strict"]
            : [];
      if (!group.length) throw Error("Unknown protection group");
      next.categories = categories.filter((c) =>
        group.includes(c)
          ? !!m.value &&
            !(c === "cosmetic" && s.adLevel === "Low") &&
            !(c === "annoyances" && s.adLevel !== "High")
          : s.categories.includes(c),
      );
      break;
    }
    case "adPause":
      if(m.value===null)delete next.adPause;
      else {
        if(!Number.isSafeInteger(m.value)||m.value<0||m.value>525600)throw Error("Choose up to 365 days.");
        next.adPause=m.value?Date.now()+60000*m.value:-1;
      }
      break;
    case "power":
      if(!m.value&&m.minutes!==undefined&&(!Number.isSafeInteger(m.minutes)||m.minutes<0||m.minutes>525600))throw Error("Invalid pause duration.");
      next.on = !!m.value;
      next.pauseUntil =
        !next.on && m.minutes>0
          ? Date.now() + m.minutes * 60_000
          : 0;
      break;
    case "category":
      if (!categories.includes(m.name)) throw Error("Unknown collection");
      next.categories = categories.filter((c) =>
        c === m.name ? !!m.value : s.categories.includes(c),
      );
      if (["cosmetic", "annoyances"].includes(m.name))
        next.adLevel = next.categories.includes("annoyances")
          ? "High"
          : next.categories.includes("cosmetic")
            ? "Medium"
            : "Low";
      break;
    case "blockedSite":
    case "unblockedSite": {
      const host = hostFromEntry(m.host),
        old = m.old ? hostname(m.old) : host;
      const key = m.kind === "blockedSite" ? "blockedSites" : "unblockedSites";
      const otherKey =
        m.kind === "blockedSite" ? "unblockedSites" : "blockedSites";
      const list = s[key] || [];
      if (m.old && old !== host && list.includes(host)) {
        throw Error(
          "An entry for that hostname already exists. Edit that entry instead.",
        );
      }
      next[key] = list.filter((h) => h !== old && h !== host);
      if (m.value) {
        next[key].push(host);
        // Keep blocked & unblocked lists mutually exclusive for the same host.
        next[otherKey] = (s[otherKey] || []).filter((h) => h !== host);
      }
      if (next.blockedSites.length + next.unblockedSites.length > 1000)
        throw Error("The harmful-site list limit is 1,000 entries.");
      break;
    }
    case "trusted":
    case "custom": {
      const host = hostFromEntry(m.host),
        old = m.old ? hostname(m.old) : host;
      if (
        m.old &&
        old !== host &&
        (m.kind === "trusted"
          ? s.trusted.includes(host)
          : s.custom.some((r) => r.host === host))
      ) {
        throw Error(
          "An entry for that hostname already exists. Edit that entry instead.",
        );
      }
      if (m.kind === "trusted") {
        next.trusted = s.trusted.filter((h) => h !== old && h !== host);
        if (m.value) next.trusted.push(host);
      } else {
        next.custom = s.custom.filter((r) => r.host !== host && r.host !== old);
        if (m.value) next.custom.push({ host, allow: m.allow === true });
      }
      if (next.trusted.length + next.custom.length > 1000)
        throw Error("The local rule limit is 1,000 entries.");
      break;
    }
    case "theme":
      if (!["system", "dark", "light"].includes(m.value))
        throw Error("Unknown theme");
      next.theme = m.value;
      break;
    case "signals":
    case "badge":
    case "logging":
    case "reduced":
    case "automatic":
      next[m.kind as "signals" | "badge" | "logging" | "reduced" | "automatic"] =
        !!m.value;
      break;
    case "clear":
      next.history = [];
      break;
    case "reset":
      return {
        ...structuredClone(defaults),
        revision: s.revision,
        date: s.date,
        checked: s.checked,
        // Regional lists follow the browser language, not a setting to undo.
        lists: s.lists.filter((x) => x.startsWith("region-")),
      };
    default:
      throw Error("Unknown setting");
  }
  if (
    next.logging &&
    [
      "power",
      "category",
      "trusted",
      "custom",
      "myFilters",
      "addFilter",
      "removeFilter",
      "list",
      "source",
      "siteSwitch",
      "harmful",
      "blockedSite",
      "unblockedSite",
    ].includes(m.kind)
  )
    next.history = [
      new Date().toISOString() +
        " · " +
        (
          {
            power: next.on ? "Protection enabled" : "Protection paused",
            category: "Collection changed",
            trusted: "Protection changed on a site",
            custom: "Blocked or allowed hosts changed",
            myFilters: "Custom filters changed",
            addFilter: "Custom filter added",
            removeFilter: "Custom filter removed",
            list: "Optional list changed",
            source: "Added list changed",
            siteSwitch: "Site controls changed",
            harmful: next.harmful
              ? "Harmful Site Blocker enabled"
              : "Harmful Site Blocker paused",
            blockedSite: "Harmful sites list changed",
            unblockedSite: "Unblocked sites list changed",
          } as Record<string, string>
        )[m.kind],
      ...next.history,
    ].slice(0, 40);
  return next;
}
