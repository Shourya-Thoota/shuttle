// What Shuttle blocked in each tab. Chrome reports every refused request, so the
// count is right at once and does not depend on the panel being open.
import { isStandIn, readTable, refused } from "./target";
import { hasMark, mark } from "./buckets";
import { getHistory, putHistory } from "./history";
import { readSyncState } from "./sync";
import type { Settings } from "./state";

export type Kind = "ads" | "trackers" | "other";
export type Blocked = { at: number; url: string; host: string; type: string; kind: Kind };
export type TabLedger = {
  /** The page that the counts belong to, and when it began to load. */
  page: string;
  since: number;
  n: Record<Kind, number>;
  hosts: Record<string, [number, Kind]>;
  recent: Blocked[];
};
const ledgerKey = (tabId: number) => "blocks:" + tabId;
const totalOf = (x?: TabLedger) => (x ? x.n.ads + x.n.trackers + x.n.other : 0);
const session = chrome.storage.session, local = chrome.storage.local;
const maxRows = 150, maxHosts = 150;

const tabs = new Map<number, TabLedger>();
/** Addresses blocked since the worker started. Pages ask which broken pictures are ours. */
const blockedUrls = new Map<number, Set<string>>();
const changed = new Set<number>();
let gained: Record<Kind, number> = { ads: 0, trackers: 0, other: 0 };
let timer = 0;
// DNR does not expose matched rules in production. Attribute only dedicated
// notice hosts to Other, separately from ads. Count confirmed declines apart.
let notices=false;
const noticeHosts=new Set<string>();
let trackerMarks: Uint32Array | undefined;

const ready = (async () => {
  const saved = await session.get(null).catch(() => ({}));
  for (const [key, value] of Object.entries(saved))
    if (key.startsWith("blocks:") && !tabs.has(+key.slice(7))) tabs.set(+key.slice(7), value as TabLedger);
  // The table holds a number for each tracker host, so a lookup makes no strings.
  trackerMarks = await readTable("tracker-hosts");
  const hosts=await (await fetch(chrome.runtime.getURL("rules/notice-domains.json"))).json();
  for(const name of hosts)noticeHosts.add(name);
})().catch(() => {});

const isTracker = (host: string, table = trackerMarks) => {
  if (!table) return false;
  for (let name = host; name.includes("."); name = name.slice(name.indexOf(".") + 1))
    if (hasMark(table, mark(name))) return true;
  return false;
};
function kindOf(host: string, type: string): Kind {
  if(notices)for(let h=host;h.includes(".");h=h.slice(h.indexOf(".")+1))if(noticeHosts.has(h))return "other";
  if (type === "font" || type === "stylesheet") return "other";
  return type === "ping" || type === "csp_report" || isTracker(host) ? "trackers" : "ads";
}
const fresh = (page: string): TabLedger => ({ page, since: Date.now(), n: { ads: 0, trackers: 0, other: 0 }, hosts: {}, recent: [] });

export async function record(tabId: number, url: string, type: string, page = "") {
  if (tabId < 0) return;
  await ready;
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return;
  }
  const entry = tabs.get(tabId) || fresh(page);
  tabs.set(tabId, entry);
  const kind = kindOf(host, type);
  entry.n[kind]++;
  gained[kind]++;
  if (entry.hosts[host]) entry.hosts[host][0]++;
  else if (Object.keys(entry.hosts).length < maxHosts) entry.hosts[host] = [1, kind];
  entry.recent.push({ at: Date.now(), url: url.slice(0, 300), host, type, kind });
  if (entry.recent.length > maxRows) entry.recent.shift();
  const urls = blockedUrls.get(tabId) || new Set();
  blockedUrls.set(tabId, urls.size > 2000 ? new Set([url]) : urls.add(url));
  touch(tabId);
}
function touch(tabId: number) {
  changed.add(tabId);
  // One page can lose a hundred requests in a second. Write once for all of them.
  timer ||= setTimeout(() => void save(), 350) as unknown as number;
}
let saving: Promise<void> = Promise.resolve();
const save = () => (saving = saving.then(write, write));
async function write() {
  timer = 0;
  const ids = [...changed], more = gained;
  changed.clear();
  gained = { ads: 0, trackers: 0, other: 0 };
  const now = Object.fromEntries(ids.filter((id) => tabs.has(id)).map((id) => [ledgerKey(id), tabs.get(id)]));
  if (Object.keys(now).length) await session.set(now).catch(() => {});
  await Promise.all(ids.map(showCount));
  const sum = more.ads + more.trackers + more.other;
  if (!sum) return;
  const { lifetimeBlocks } = await local.get("lifetimeBlocks");
  await local.set({ lifetimeBlocks: (Number(lifetimeBlocks) || 0) + sum });
  const owner = (await readSyncState()).account?.account_id;
  const history = await getHistory(owner);
  if (!history.since) return;
  const counts = (history.days[new Date().toISOString().slice(0, 10)] ??= [0, 0, 0]);
  counts[0] += more.ads;
  counts[1] += more.trackers;
  counts[2] += more.other;
  await putHistory(history, owner);
}

const short = (n: number) => (n > 999 ? "999+" : String(n));
/** The number on the toolbar icon. The VPN and "OFF" labels come first. */
async function showCount(tabId: number) {
  const { state } = (await local.get("state")) as { state?: Settings };
  const { vpnView } = (await session.get("vpnView")) as { vpnView?: { active?: boolean } };
  const n = totalOf(tabs.get(tabId));
  const show = !!state?.on && state.badge !== false && !vpnView?.active && n > 0;
  await chrome.action.setBadgeText({ tabId, text: show ? short(n) : (null as unknown as string) }).catch(() => {});
}
export async function showCounts() {
  await ready;
  await Promise.all([...tabs.keys()].map(showCount));
}
export async function forget(tabId: number) {
  await ready;
  tabs.delete(tabId);
  blockedUrls.delete(tabId);
  changed.delete(tabId);
  await session.remove(ledgerKey(tabId));
}
/** Say which of these addresses Shuttle refused, in the same order. */
export const wereBlocked = (tabId: number, urls: unknown) =>
  Array.isArray(urls) ? urls.slice(0, 100).map((url) => !!blockedUrls.get(tabId)?.has(String(url))) : [];

/** The address of the listed scam page that a tab tried to open. */
const listedKey = (tabId: number) => "listed:" + tabId;
export async function listedPage(tabId: number) {
  const key = listedKey(tabId), url = (await session.get(key))[key];
  await session.remove(key);
  return typeof url === "string" && /^https?:/.test(url) ? url : "";
}

const parts = ["sub_frame", "stylesheet", "script", "image", "font", "object", "xmlhttprequest", "ping", "media", "websocket", "other"] as `${chrome.webRequest.ResourceType}`[];
const everywhere = ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"];
export function watchRequests() {
local.get("cosmetic").then(x=>{notices=!!(x.cosmetic as {cookies?:boolean}|undefined)?.cookies;}).catch(()=>{});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==="local"&&changes.cosmetic)notices=!!(changes.cosmetic.newValue as {cookies?:boolean}|undefined)?.cookies;
});

  chrome.webRequest.onBeforeRequest.addListener(
    (d) => {
      // A page that Chrome loads early in the background is not on screen yet.
      if (d.tabId < 0 || d.documentLifecycle === "prerender") return undefined;
      const next = fresh(d.url);
      blockedUrls.delete(d.tabId);
      void ready.then(() => {
        tabs.set(d.tabId, next);
        touch(d.tabId);
      });
      return undefined;
    },
    { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] },
  );
  chrome.webRequest.onErrorOccurred.addListener(
    (d) => {
      if (!refused(d.error) || d.tabId < 0 || d.documentLifecycle === "prerender") return;
      void record(d.tabId, d.url, d.type);
      // Chrome shows an error page inside a blocked frame. Ask the parent page to close it.
      if (d.type === "sub_frame")
        void chrome.tabs.sendMessage(d.tabId, { kind: "blocked-frame", url: d.url }, { frameId: Math.max(0, d.parentFrameId) }).catch(() => {});
    },
    { urls: everywhere, types: parts },
  );
  chrome.webRequest.onBeforeRedirect.addListener(
    (d) => {
      if (d.redirectUrl.endsWith("/blocked.html?listed")) void session.set({ [listedKey(d.tabId)]: d.url });
    },
    { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] },
  );
  // A request that got a local stand-in never left the browser, so it counts too.
  chrome.webRequest.onBeforeRedirect.addListener(
    (d) => {
      if (d.tabId >= 0 && isStandIn(d.redirectUrl)) void record(d.tabId, d.url, d.type);
    },
    { urls: ["http://*/*", "https://*/*"], types: ["script", "xmlhttprequest", "image", "media", "sub_frame", "stylesheet"] },
  );
}
