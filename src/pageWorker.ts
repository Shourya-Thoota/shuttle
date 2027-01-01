// Worker side of page hiding: storage records, user styles and page scripts.
import { toBuckets } from "./compile";
import { extras } from "./lists";
import { anyGeneric, listIndex, liveLists, liveStamp } from "./live";
import { anyKey, wideKey, type Wide } from "./page";
import { effective, type Settings } from "./state";
declare const __FILTER_BUILD__: string;
const local = chrome.storage.local;
const annoyance = new Set(extras.filter((x) => x.group === "annoyance").map((x) => x.id));
type Sites = Record<string, string>;
type Pages = { sites: Sites; wide: Wide };

let installing: Promise<void> = Promise.resolve();
/**
 * Copy the hiding filters that are on into storage, once for each change. Pages
 * then read a few small records and never wait for the worker.
 */
export function installPageFilters(s: Settings) {
  return (installing = installing.catch(() => {}).then(() => install(s)));
}
async function install(s: Settings) {
  const stamp = await liveStamp(s);
  if ((await local.get("hideBuild")).hideBuild === stamp) return;
  const read = async (id: string): Promise<Pages> => (await fetch(chrome.runtime.getURL("rules/pages-" + id + ".json"))).json();
  const live = await liveLists({ ...s, categories: ["ads", "trackers"] },"other");
  const notices=s.lists.includes("cookies");
  const cookie=notices ? await read("cookies") as Pages & {generic:unknown} : undefined;
  const changes=notices ? await liveLists(s,"cookie") : [];
  const ai=s.lists.includes("ai") ? await read("ai") as Pages & {generic:unknown} : undefined;
  const aiChanges=ai ? await liveLists(s,"ai") : [];
  const more = s.lists.filter((id) => id!=="cookies" && id!=="ai" && annoyance.has(id));
  const [core, ...rest] = await Promise.all(["core", ...s.lists.filter((id) => !annoyance.has(id)), ...more].map(read));
  if (!Object.keys(core?.sites || {}).length) throw Error("Invalid page filter index.");
  const last = rest.length - more.length;
  await local.set({
    ...toBuckets([core.sites, ...rest.slice(0, last).map((x) => x.sites), ...live.map((x) => x.sites)]),
    ...toBuckets(rest.slice(last).map((x) => x.sites), "more:"),
    [wideKey]: [core, ...rest].flatMap((x, i) => x.wide.map((row) => (i > last ? [...row.slice(0, 3), 1] : row))),
    [anyKey]: anyGeneric(live),
    ...toBuckets([cookie?.sites||{},...changes.map(x=>x.sites)],"cookie:"),
    ...toBuckets([ai?.sites||{},...aiChanges.map(x=>x.sites)],"ai:"),
    aiWide:ai?.wide||[],
    aiGeneric:ai?[ai.generic,anyGeneric(aiChanges)].filter(Boolean):[],
    cookieWide:cookie?.wide||[],
    cookieGeneric:cookie?[cookie.generic,anyGeneric(changes)].filter(Boolean):[],
  });
  // Pages listen for this one key, so write it after all the records.
  await local.set({ hideBuild: stamp });
}

type Script = chrome.scripting.RegisteredContentScript;
const everyPage = ["http://*/*", "https://*/*"];
const under = (host: string) => "*://*." + host + "/*";

/** The page scripts that the current settings need. Off means no script at all. */
async function wantedScripts(s: Settings): Promise<Script[]> {
  if (!s.on) return [];
  const { scripts, generic } = await listIndex();
  const rules = Object.entries(s.websiteRules), now = Date.now();
  const calm = [
    ...s.trusted, ...Object.entries(s.relaxed).filter(([, until]) => until > now).map(([h]) => h),
    ...rules.filter(([, r]) => r.level === "Off" || r.level === "Low").map(([h]) => h),
  ];
  const medium = rules.filter(([, r]) => r.level === "Medium").map(([h]) => h);
  const page = { world: "MAIN", runAt: "document_start", allFrames: true, persistAcrossSessions: true } as const;
  const except = (hosts: string[]) => (hosts.length ? { excludeMatches: [...new Set(hosts)].sort().map(under) } : {});
  const out: Script[] = [];
  // The YouTube switch covers the page scripts for YouTube as well.
  if (s.disabledPresets.includes("youtube")) calm.push("youtube.com", "youtube-nocookie.com");
  for (const id of ["core", ...s.lists]) {
      const independent=id==="cookies"||id==="ai";
      if(!independent&&(!s.categories.includes("ads")||s.adLevel==="Low"))continue;
      const hosts = independent?s.trusted:annoyance.has(id) ? [...calm, ...medium] : calm;
      // Each file finds out by itself if it has something for the page. A list of every
      // site would be slower for Chrome to check than that.
      for (const { name, world } of scripts[id] || [])
        out.push({ id: "shuttle-" + name, js: [name + ".js"], matches: everyPage, ...except(hosts), ...page, world, matchOriginAsFallback: true } as Script);
      if (!independent&&generic.includes(id))
        out.push({ id: "shuttle-names-" + id, js: ["generic-" + id + ".js"], matches: everyPage, ...except(hosts), ...page, world: "ISOLATED", allFrames: false });
    }
  const quiet = rules.filter(([h, r]) => r.block?.includes("popups") && !s.trusted.includes(h)).map(([h]) => under(h)).sort();
  if (quiet.length) out.push({ id: "shuttle-no-popups", js: ["no-popups.js"], matches: quiet, ...page, matchOriginAsFallback: true } as Script);
  if (s.signals) out.push({ id: "shuttle-signal", js: ["privacy-signal.js"], matches: everyPage, ...page });
  return out;
}
export async function syncPageScripts(s: Settings) {
  const want = await wantedScripts(effective(s));
  const sign = JSON.stringify([__FILTER_BUILD__, want]);
  const have = (await chrome.scripting.getRegisteredContentScripts()).map((x) => x.id);
  const stored = (await local.get("pageScripts")).pageScripts;
  // Chrome forgets the scripts after an update of the extension, so count them too.
  if (stored === sign && have.length === want.length) return;
  if (have.length) await chrome.scripting.unregisterContentScripts({ ids: have });
  if (want.length) await chrome.scripting.registerContentScripts(want);
  await local.set({ pageScripts: sign });
}

/** Chrome's own ad and link reporting. Shuttle gives each setting back when it is off. */
export async function syncBrowserPrivacy(s: Settings) {
  const off = s.on && s.signals;
  const web = chrome.privacy?.websites as unknown as Record<string, chrome.types.ChromeSetting<boolean> | undefined> | undefined;
  for (const name of ["hyperlinkAuditingEnabled", "topicsEnabled", "fledgeEnabled", "adMeasurementEnabled"]) {
    // Newer Chrome versions drop some of these. Skip the ones that are gone.
    const setting = web?.[name];
    if (!setting) continue;
    try {
      const { value, levelOfControl } = await setting.get({});
      if (off && value !== false && /^control/.test(levelOfControl)) await setting.set({ value: false });
      if (!off && levelOfControl === "controlled_by_this_extension") await setting.clear({});
    } catch {}
  }
}

const cssList = (value: unknown) =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === "string" && x.length < 400_000).slice(0, 200) : [];

/** Add or remove hiding rules as user styles in the exact document that asked. */
export async function pageCss(m: { add?: unknown; remove?: unknown }, sender: chrome.runtime.MessageSender) {
  if (sender.tab?.id == null || !sender.documentId) return;
  const target = { tabId: sender.tab.id, documentIds: [sender.documentId] };
  await Promise.all([
    ...cssList(m.remove).map((css) => chrome.scripting.removeCSS({ target, css, origin: "USER" })),
    ...cssList(m.add).map((css) => chrome.scripting.insertCSS({ target, css, origin: "USER" })),
  ]);
}
