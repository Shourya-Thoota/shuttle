// Close the ad tabs and windows that pages open. Request rules cannot do this,
// because a new tab is a normal page load.
import { getDomain } from "tldts";
import { within } from "./page";
import { siteLevel, type View } from "./page";
import { parseFilters, type PopupRule } from "./filters";
import { effective, migrate, type Settings } from "./state";
import { isListOn, listIndex, liveLists, packaged, type PopupSet } from "./live";
import { hasMark, mark } from "./buckets";
import { record } from "./ledger";

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};
// Use the public suffix list, so news.co.uk and ads.co.uk are different sites.
const site = (host: string) => getDomain(host, { allowPrivateDomains: true }) ?? host;
const patterns = new Map<string, RegExp | null>();
function pattern(text: string, exact?: 1) {
  const key = (exact || "") + text;
  if (!patterns.has(key)) {
    let made: RegExp | null = null;
    try {
      made = new RegExp(text, exact ? "" : "i");
    } catch {}
    patterns.set(key, made);
  }
  return patterns.get(key);
}

/** Decide if a new tab is an ad. "from" is the page that opened it. */
export function isPopupAd(url: string, from: string, sets: PopupSet[]) {
  const host = hostOf(url), opener = hostOf(from);
  if (!host || !opener) return false;
  const applies = (r: PopupRule) =>
    (!r.party || (site(host) !== site(opener)) === (r.party === 3)) &&
    (!r.from || r.from.some((x) => within(opener, x))) &&
    !r.not?.some((x) => within(opener, x)) &&
    !r.notTo?.some((x) => within(host, x)) &&
    (!r.host || within(host, r.host)) && (!r.to || r.to.some((x) => within(host, x))) &&
    (r.match ? !!pattern(r.match, r.exact)?.test(url) : !!(r.host || r.to));
  const rules = sets.flatMap((x) => x.rules);
  if (rules.some((r) => r.allow && applies(r))) return false;
  // A listed host can still open its own pages, for a visitor who chose to go there.
  return (site(host) !== site(opener) && sets.some((x) => x.hosts.some((name) => within(host, name)))) || rules.some((r) => !r.allow && applies(r));
}

async function popupSets(s: Settings): Promise<PopupSet[]> {
  const now = effective(s), { popups } = await listIndex();
  const mine = parseFilters(s.myFilters).network.flatMap((f) => (f.popup ? [f.popup] : []));
  return [
    ...(now.categories.includes("ads") ? [popups.core] : []),
    ...Object.entries(popups).filter(([id]) => id !== "core" && isListOn(now, id)).map(([, x]) => x),
    ...(await liveLists(now)).map((x) => x.popups),
    { hosts: [], rules: mine },
  ];
}
/** Hosts that serve only ads, as fingerprints. Read it for a new tab and not before. */
let adHosts: Promise<Uint32Array> | undefined;
async function servesAds(url: string) {
  const table = await (adHosts ??= packaged("ad-hosts.bin").then(async (r) => new Uint32Array(await r.arrayBuffer())));
  for (let name = hostOf(url); name.includes("."); name = name.slice(name.indexOf(".") + 1)) if (hasMark(table, mark(name))) return true;
  return false;
}
async function shouldClose(url: string, from: string) {
  if (!/^https?:/.test(url) || !/^https?:/.test(from)) return false;
  const { state } = (await chrome.storage.local.get("state")) as { state?: Settings };
  const s = migrate(state);
  const { enabled, level } = siteLevel(effective(s) as View, hostOf(from));
  if (!enabled || level === "Off" || s.unblockedSites.some((x) => within(hostOf(url), x))) return false;
  const sets = await popupSets(s);
  if (isPopupAd(url, from, sets)) return true;
  // The user, or a list, can allow a host that also serves ads.
  const kept = sets.flatMap((x) => x.rules).filter((r) => r.allow);
  return effective(s).categories.includes("ads") && site(hostOf(url)) !== site(hostOf(from)) &&
    !s.custom.some((r) => r.allow && within(hostOf(url), r.host)) &&
    !isPopupAd(url, from, [{ hosts: [], rules: kept.map(({ allow: _, ...r }) => r) }]) && servesAds(url);
}

// A new tab often starts blank and moves to the ad a moment later, so watch it for
// a few seconds. The page behind it can move to an ad as well.
const watchFor = 5000;
const opened = new Map<number, { by: number; from: string; until: number }>();
const behind = new Map<number, { from: string; until: number }>();

async function check(tabId: number, url: string) {
  const tab = opened.get(tabId);
  if (tab && tab.until > Date.now() && (await shouldClose(url, tab.from))) {
    opened.delete(tabId);
    await chrome.tabs.remove(tabId).catch(() => {});
    await record(tab.by, url, "popup", tab.from);
    return;
  }
  const page = behind.get(tabId);
  if (page && page.until > Date.now() && url !== page.from && (await shouldClose(url, page.from))) {
    behind.delete(tabId);
    await chrome.tabs.update(tabId, { url: page.from }).catch(() => {});
    await record(tabId, url, "popup", page.from);
  }
}
export function watchPopups() {
  chrome.tabs.onCreated.addListener((tab) => {
    const id = tab.id, by = tab.openerTabId;
    if (id == null || by == null) return;
    void (async () => {
      const from = (await chrome.tabs.get(by).catch(() => null))?.url || "";
      if (!/^https?:/.test(from)) return;
      const until = Date.now() + watchFor;
      opened.set(id, { by, from, until });
      behind.set(by, { from, until });
      const now = await chrome.tabs.get(id).catch(() => null);
      const url = now?.pendingUrl || now?.url || tab.pendingUrl;
      if (url) await check(id, url);
    })();
  });
  chrome.tabs.onUpdated.addListener((id, info) => {
    if (info.url && (opened.has(id) || behind.has(id))) void check(id, info.url);
  });
  chrome.tabs.onRemoved.addListener((id) => {
    opened.delete(id);
    behind.delete(id);
  });
}
