// Fresh filters between releases. Shuttle downloads the same public lists that it
// ships, compiles only the lines that are new, and adds them on top. It also reads
// lists that the user added by address. All of it is data: nothing runs as code.
import { chosen, compileCosmetic, compileNetwork, joinGeneric, mergeRules, packPopups, plainLines } from "./compile";
import { hasMark, mark } from "./buckets";
import { adsOffSites, firstListRule, withoutFirm } from "./engine";
import type { PopupRule } from "./filters";
import { coreLists, listOrigin, ublockLists, ublockOrigin } from "./lists";
import { tier, warning } from "./rules";
import { effective, type Settings } from "./state";
import { readTable } from "./target";
declare const __FILTER_BUILD__: string;
declare const __LIST_REVISION__: string;
declare const __UBLOCK_REVISION__: string;

type Rule = Omit<chrome.declarativeNetRequest.Rule, "id">;
type Generic = { names: string; bits?: string; loose: string };
export type PopupSet = { hosts: string[]; rules: PopupRule[] };
export type Compiled = { rules: Rule[]; /** Whole pages that a scam list names. */ harmful?: Rule[]; sites: Record<string, string>; generic: Generic; popups: PopupSet; added: number; removed: number };
export type ListUpdate = { build: string; revision: string; date: string; lists: Record<string, Compiled> };
export type SourceInfo = { title: string; filters: number; skipped: number; date: string; error?: string };
type ListIndex = { scripts: Record<string, { name: string; world: "MAIN" | "ISOLATED" }[]>; generic: string[]; popups: Record<string, PopupSet>; sources: Record<string, string[] | string> };

const local = chrome.storage.local;
export const packaged = async (file: string) => fetch(chrome.runtime.getURL("rules/" + file));
let index: Promise<ListIndex> | undefined;
export const listIndex = ():Promise<ListIndex> => (index ??= packaged("index.json").then((r) => r.json()));

const revisionHeader = { Accept: "application/vnd.github.sha" };
async function download(url: string, limit: number, headers?: Record<string, string>) {
  const res = await fetch(url, {
    headers, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
    // A pinned list address never redirects. An address that the user typed may.
    redirect: [listOrigin, ublockOrigin].some((x) => url.startsWith(x)) ? "error" : "follow",
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok || !res.body) throw Error("The list server answered " + res.status + ". Try again later.");
  if (!res.url.startsWith("https://")) throw Error("The list moved to an address without https://.");
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limit) throw Error("The list is larger than " + Math.round(limit / 1e6) + " MB.");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return text + decoder.decode();
}

function compile(lines: string[], priority: number): Compiled & { skipped: number } {
  const net = compileNetwork(lines, priority);
  const pages = compileCosmetic([lines], net.pages);
  const plain = (rules: object[]) => mergeRules(rules).map(({ id: _, ...rule }) => rule as Rule);
  return {
    rules: plain([...net.allow, ...net.block]),
    ...(priority === tier.malvertising ? { harmful: plain(net.whole.map(warning)) } : {}),
    sites: pages.sites, generic: pages.generic, popups: packPopups(net.popups) as PopupSet,
    added: lines.length, removed: 0,
    skipped: net.skipped + pages.stats.skipped,
  };
}

/**
 * Compare one list with the copy in this release. "others" are the packaged lists that
 * share a rule set with it, because a host that one of them names has to stay blocked.
 */
export function difference(text: string, known: Uint32Array, hosts: Iterable<string>, fixed: Uint32Array, priority: number, others: Uint32Array[] = []): Compiled {
  const lines = plainLines(text);
  let same = 0;
  const fresh = lines.filter((line) => (hasMark(known, mark(line)) ? (same++, false) : true));
  if (same < known.length * 0.65) throw Error("The new list is very different. Shuttle keeps the last good one.");
  const listed = new Set<string>();
  for (const line of lines) {
    const host = /^\|\|([a-z0-9.-]+)\^/.exec(line)?.[1];
    if (host) listed.add(host);
  }
  const covered = (host: string, has: (name: string) => boolean) => {
    for (let name = host; name.includes("."); name = name.slice(name.indexOf(".") + 1)) if (has(name)) return true;
    return false;
  };
  // The list authors take a host off when blocking it broke a site.
  const names = (list: Uint32Array, host: string) => ["^$third-party", "^", "^$3p"].some((end) => hasMark(list, mark("||" + host + end)));
  const gone = [...new Set(hosts)].filter((host) =>
    !covered(host, (x) => listed.has(x)) && !covered(host, (x) => hasMark(fixed, mark(x))) &&
    names(known, host) && !others.some((list) => covered(host, (x) => names(list, x)))).sort();
  const out: Compiled = compile(fresh, priority);
  if (gone.length) out.rules.unshift({ priority, action: { type: "allow" }, condition: { requestDomains: gone } } as Rule);
  return { ...out, removed: gone.length };
}

const categoryOf = new Map(coreLists.map((x) => [x.id, x.category]));
/** The rule set that holds a list: its category, or the optional list that it belongs to. */
const setOf = (id: string) => categoryOf.get(id) || ublockLists.find((x) => x.id === id)?.set || id;
export const isListOn = (s: Settings, id: string) => (categoryOf.has(id) ? s.categories : s.lists).includes(setOf(id));
const readUpdate = async () => {
  const { listUpdate } = (await local.get("listUpdate")) as { listUpdate?: ListUpdate };
  return listUpdate?.build === __FILTER_BUILD__ ? listUpdate : undefined;
};
const sourceKey = (url: string) => "source:" + url;

/** Everything on top of the packaged lists that is on now. */
export async function liveLists(s: Settings, group:"all"|"cookie"|"ai"|"other"="all"): Promise<Compiled[]> {
  const update = await readUpdate();
  const keys = group==="cookie"||group==="ai"?[]:s.sources.filter((x) => x.on).map((x) => sourceKey(x.url));
  const sources = keys.length ? await local.get(keys) : {};
  return [...Object.entries(update?.lists || {}).filter(([id]) => isListOn(s, id)&&(group==="all"||(group==="other"
      ? !["cookies","ai"].includes(setOf(id))
      : setOf(id)===(group==="cookie"?"cookies":"ai")))).map(([, x]) => x),
    ...keys.map((x) => sources[x] as Compiled | undefined).filter((x) => !!x)];
}
/** Changes when any of that changes. */
export async function liveStamp(s: Settings) {
  const { sourceInfo = {} } = (await local.get("sourceInfo")) as { sourceInfo?: Record<string, SourceInfo> };
  return JSON.stringify([__FILTER_BUILD__, (await readUpdate())?.revision, s.lists, s.sources.filter((x) => x.on).map((x) => [x.url, sourceInfo[x.url]?.date])]);
}

/** Download the newest lists. The revision is one commit, so all parts match. */
export async function updated(s: Settings, forced = true): Promise<Settings> {
  const checked = new Date().toISOString();
  await refreshSources(s, forced);
  const newest = async (path: string) => {
    const answer = (await download("https://api.github.com/repos/" + path, 1000, revisionHeader)).trim();
    if (!/^[0-9a-f]{40}$/.test(answer)) throw Error("The list server sent an unexpected answer. Try again later.");
    return answer;
  };
  const [easylist, ublock] = await Promise.all([newest("easylist/easylist/commits/master"), newest("uBlockOrigin/uAssets/commits/gh-pages")]);
  const revision = easylist + " " + ublock;
  const old = await readUpdate();
  const { sources } = await listIndex();
  const wanted = Object.keys(sources).filter((id) => isListOn(s, id));
  if (revision === __LIST_REVISION__ + " " + __UBLOCK_REVISION__ && !old) return { ...s, checked, error: "" };
  if (old?.revision === revision && wanted.every((id) => old.lists[id])) return { ...s, checked, error: "" };
  const fixed = await readTable("fixed");
  const marksOf = new Map(await Promise.all(wanted.map(async (id) => [id, await readTable("known-" + id)] as const)));
  const lists: ListUpdate["lists"] = {};
  for (const id of wanted) {
    const from = sources[id], set = setOf(id);
    const origin = ublockLists.some((x) => x.id === id) ? ublockOrigin + ublock : listOrigin + easylist;
    const texts = await Promise.all((Array.isArray(from) ? from.map((x) => origin + "/" + x) : [from]).map((x) => download(x, 6e6)));
    const file = await packaged((categoryOf.has(id) ? "" : "list-") + set + ".json").catch(() => null);
    const rules = file?.ok ? ((await file.json()) as Rule[]) : [];
    const hosts = rules.filter((r) => r.action.type === "block" && !r.condition.urlFilter && !r.condition.regexFilter).flatMap((r) => r.condition.requestDomains || []);
    const others = wanted.filter((x) => x !== id && setOf(x) === set).map((x) => marksOf.get(x)!);
    const base = set === "trackers" ? tier.trackers : set === "malvertising" ? tier.malvertising : tier.ads;
    lists[id] = difference(chosen(texts.join("\n")), marksOf.get(id)!, hosts, fixed, base, others);
  }
  await local.set({ listUpdate: { build: __FILTER_BUILD__, revision, date: checked.slice(0, 10), lists } satisfies ListUpdate });
  return { ...s, revision, date: checked.slice(0, 10), checked, error: "" };
}

/** Read the lists that the user added. One that fails keeps its last good copy. */
export async function refreshSources(s: Settings, forced = false) {
  const { sourceInfo = {} } = (await local.get("sourceInfo")) as { sourceInfo?: Record<string, SourceInfo> };
  const next: Record<string, SourceInfo> = {};
  await Promise.all(s.sources.map(async ({ url, on, title }) => {
    const info = sourceInfo[url];
    if (info) next[url] = info;
    if (!on || (!forced && info && !info.error && Date.now() - Date.parse(info.date) < 72e6)) return;
    try {
      const text = await download(url, 6e6);
      if (/^\s*</.test(text)) throw Error("This address opens a web page, not a filter list.");
      const lines = plainLines(text), { skipped, ...data } = compile(lines, tier.ads);
      if (skipped >= lines.length) throw Error("Shuttle found no filters at this address.");
      const name = /^!\s*Title:\s*(.+)$/im.exec(text.slice(0, 5000))?.[1].trim().slice(0, 80);
      next[url] = { title: name || title, filters: lines.length - skipped, skipped, date: new Date().toISOString() };
      await local.set({ [sourceKey(url)]: data });
    } catch (error) {
      const reason = error instanceof TypeError ? "Shuttle could not reach this address." : (error as Error).name === "TimeoutError" ? "The list server took too long." : (error as Error).message;
      next[url] = { ...(info || { title, filters: 0, skipped: 0, date: "" }), error: reason };
    }
  }));
  await local.set({ sourceInfo: next });
  const stale = Object.keys(sourceInfo).filter((url) => !next[url]).map(sourceKey);
  if (stale.length) await local.remove(stale);
  return next;
}

/** Give Chrome the rules from updates and added lists. Packaged rules stay as they are. */
export async function syncListRules(s: Settings, dnr = chrome.declarativeNetRequest) {
  const now = effective(s);
  const calm = s.on && now.categories.includes("ads") ? adsOffSites(now) : [];
  const stamp = JSON.stringify([s.on, now.categories, now.lists, s.harmful, calm, await liveStamp(s)]);
  const { listRules } = (await local.get("listRules")) as { listRules?: { stamp: string; count: number } };
  const old = (await dnr.getDynamicRules()).filter((r) => r.id >= firstListRule);
  if (listRules?.stamp === stamp && listRules.count === old.length) return;
  const firm = calm.length ? ((await (await packaged("firm.json")).json()) as Rule["condition"][]) : [];
  const found = s.on ? [...withoutFirm(calm, firm), ...(await liveLists(now)).flatMap((x) => [...x.rules, ...((s.harmful && x.harmful) || [])])] : [];
  const usable = await Promise.all(found.map(async (r) => !r.condition.regexFilter ||
    (await dnr.isRegexSupported({ regex: r.condition.regexFilter, isCaseSensitive: r.condition.isUrlFilterCaseSensitive })).isSupported));
  // Chrome has a limit. Exceptions go first, because they keep sites working.
  const order = (r: Rule) => (r.action.type === "allow" ? 0 : 1);
  let patterns = 0, changes = 0;
  const room = Math.max(0, (dnr.MAX_NUMBER_OF_DYNAMIC_RULES ?? 5000) - 4600);
  const rules = found.filter((_, i) => usable[i]).sort((a, b) => order(a) - order(b))
    .filter((r) => (!r.condition.regexFilter || patterns++ < 500) && (["allow", "block"].includes(r.action.type) || changes++ < 1000))
    .slice(0, room).map((r, i) => ({ ...r, id: firstListRule + i }));
  await dnr.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules: rules as chrome.declarativeNetRequest.Rule[] });
  await local.set({ listRules: { stamp, count: rules.length } });
}
export const anyGeneric = (lists: Compiled[]) => {
  const generic = joinGeneric(lists.map((x) => x.generic)) as Generic;
  return generic.names.length > 2 || generic.loose ? generic : null;
};
