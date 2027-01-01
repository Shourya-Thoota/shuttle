import {protect} from "./identity";
import { browserName } from "./target";
import { getHistory, putHistory } from "./history";
import { securityEvent,editVpnBypass, vpnCommand } from "./vpnBrowser";
import { restore } from "./backup";
import { applyDesktopDocument } from "./desktopIdentity";
import { deviceCommand, watchDevices } from "./deviceSession";
import { defaults, migrate, change, covers, hostname, type Settings } from "./state";
import { reconcile as applyRules } from "./engine";
import {effective} from "./state";
import { installPageFilters, pageCss, syncBrowserPrivacy, syncPageScripts } from "./pageWorker";
import { forget, listedPage, showCounts, watchRequests, wereBlocked } from "./ledger";
import { tier } from "./rules";
import { watchPopups } from "./popups";
import { refreshSources, syncListRules, updated } from "./live";
import { regionsFor } from "./lists";
import { parseFilters } from "./filters";
const reconcile=async(s:Settings)=>{
  await applyRules(effective(s));
  // Network rules are the protection. A problem in one of these must not undo them.
  for(const step of [syncListRules,syncPageScripts,syncBrowserPrivacy,installPageFilters])
    await step(s).catch(e=>console.warn("Shuttle:",e));
};
import {
  DEFAULT_SYNC_SERVER,
  logoutVibhav,
  normalizeServerUrl,
  pollVibhavLogin,
  pushAndPullSync,
  readSyncState,
  startVibhavLogin,
  writeSyncState,
} from "./sync";
import { claimBlocks } from "./tally";
const local = chrome.storage.local;
const session = chrome.storage.session;
const syncAlarm = "vibhav-sync";
let queue: Promise<any> = Promise.resolve();
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let applyingCloudSettings = false;

export type DebugLogEntry = {
  time: string;
  kind: string;
  host: string;
  action: string;
  detail: string;
};

async function addLifetimeBlocks(delta: number) {
  if (delta <= 0) return;
  const data = await local.get("lifetimeBlocks");
  const cur = typeof data.lifetimeBlocks === "number" ? data.lifetimeBlocks : 0;
  await local.set({ lifetimeBlocks: cur + delta });
}

async function appendDebugLogs(entries: DebugLogEntry[]) {
  const declined=entries.filter(e=>e.kind==="cookie").length;
  if(declined)await local.set({cookieDeclines:(Number((await local.get("cookieDeclines")).cookieDeclines)||0)+declined});
  if (!entries.length) return;
  const data = await local.get("debugLogs");
  const prev = Array.isArray(data.debugLogs)
    ? (data.debugLogs as DebugLogEntry[])
    : [];
  const next = [...entries.reverse(), ...prev].slice(0, 300);
  await local.set({ debugLogs: next });
  // The total counts blocked requests, which ledger.ts sees. A box hidden or a wall
  // closed on the page is not one, so only a harmful site warning adds to it here.
  const blockCount = entries.filter((e) => e.kind === "harmful").length;
  if (blockCount > 0) await addLifetimeBlocks(blockCount);
}

// Per-tab temporary bypasses when a user clicks "Visit Anyway" on blocked.html.
// Cleared automatically when that tab closes so reopening the site blocks again.
async function getTabBypasses(): Promise<Record<string, string[]>> {
  try {
    const data = await session?.get("tabBypasses");
    return (data?.tabBypasses as Record<string, string[]>) || {};
  } catch {
    return {};
  }
}

async function addTabBypass(tabId: number, host: string) {
  const map = await getTabBypasses();
  const key = String(tabId);
  const list = map[key] || [];
  if (!list.includes(host)) map[key] = [...list, host];
  await session.set({ tabBypasses: map });
  if (!(await hasTabBypass(tabId, host)))
    throw Error("Could not save this tab exception. Try again.");
  await syncTabBypasses();
}

/** Chrome also needs to know, because a listed page opens the warning before it loads. */
async function syncTabBypasses() {
  const first = 1_000, map = await getTabBypasses(), dnr = chrome.declarativeNetRequest;
  const old = (await dnr.getSessionRules()).filter((r) => r.id >= first && r.id < first + 1_000).map((r) => r.id);
  await dnr.updateSessionRules({
    removeRuleIds: old,
    addRules: Object.entries(map).slice(0, 1_000).map(([tabId, hosts], i) => ({
      id: first + i, priority: tier.trusted, action: { type: "allow" },
      condition: { tabIds: [+tabId], requestDomains: hosts, resourceTypes: ["main_frame"] },
    }) as chrome.declarativeNetRequest.Rule),
  });
}

async function hasTabBypass(tabId: number, host: string) {
  const map = await getTabBypasses();
  const list = map[String(tabId)] || [];
  return list.includes(host);
}

async function clearTabBypass(tabId: number) {
  const map = await getTabBypasses();
  if (!(String(tabId) in map)) return;
  delete map[String(tabId)];
  await session?.set({ tabBypasses: map }).catch(() => {});
  await syncTabBypasses().catch(() => {});
}

async function clearHostBypassEverywhere(host: string) {
  const map = await getTabBypasses();
  let changed = false;
  for (const [k, list] of Object.entries(map)) {
    const filtered = list.filter((h) => h !== host);
    if (filtered.length !== list.length) {
      changed = true;
      if (filtered.length) map[k] = filtered;
      else delete map[k];
    }
  }
  if (!changed) return;
  await session?.set({ tabBypasses: map }).catch(() => {});
  await syncTabBypasses().catch(() => {});
}

function serial<T>(work: () => Promise<T>): Promise<T> {
  const p = queue.then(work);
  queue = p.catch(() => {});
  return p;
}
/** The settings that every page reads. */
function pageView(s: Settings) {
  const mine = parseFilters(s.myFilters);
  return {
    automatic:s.automatic,websiteRules:s.websiteRules,disabledPresets:s.disabledPresets,relaxed:s.relaxed,adLevel:s.adLevel,
    on: s.on,
    trusted: s.trusted,
    categories: effective(s).categories,
    reduced: s.reduced,
    identity: s.identity,
    cookies:s.lists.includes("cookies"),ai:s.lists.includes("ai"),
    analysis: effective(s).analysis && effective(s).categories.includes("ads"),
    analysisLevel:s.analysisLevel,
    linkCleaner: s.linkCleaner,
    harmful: s.harmful,
    blockedSites: s.blockedSites,
    unblockedSites: s.unblockedSites,
    myCosmetic: mine.cosmetic,
    myCosmeticExceptions: mine.cosmeticExceptions,
  };
}
async function publish(s: Settings) {
  const vpn=(await chrome.storage.session.get("vpnView")).vpnView as {active:boolean}|undefined;
 if(!vpn?.active){
 await chrome.action.setBadgeBackgroundColor({color:s.on?"#2455c7":"#515c63"});
 await chrome.action.setBadgeText({text:s.on?"":"OFF"});
 await chrome.action.setTitle({title:s.on?"Shuttle · Protected":"Shuttle · Protection Off"});
 }
  await local.set({
    state: s,
    cosmetic: pageView(s),
  });
  await showCounts();
  const until=Object.values(s.relaxed||{});
  if(until.length)await chrome.alarms.create("site-expiry",{when:Math.min(...until)});
  await local.remove("pending");
  if (!applyingCloudSettings) scheduleCloudPush();
}

async function runCloudSync(
  preferCloudSettings = false,
  erase?: string,
  manual = false,
) {
  const syncState = await readSyncState();
  if (!syncState.sessionId || !syncState.serverUrl) return syncState;
  if (!manual && !erase) {
    if ((await getHistory(syncState.account?.account_id)).syncPaused)
      return syncState;
    if (
      !preferCloudSettings &&
      syncState.status === "synced" &&
      syncState.lastSync &&
      Date.now() - Date.parse(syncState.lastSync) < 1500
    )
      return syncState;
  }
  const s = await recover();
  const result = await pushAndPullSync(s, erase);
  if (result.cloudSettings && Object.keys(result.cloudSettings).length) {
    const merged = migrate({
      ...restore(s, result.cloudSettings),
      pauseUntil: s.pauseUntil,adPause:s.adPause,
    });
    if (s.pauseUntil > Date.now()) merged.on = false;
    applyingCloudSettings = true;
    try {
      await transition(s, merged);
    } finally {
      applyingCloudSettings = false;
    }
  }
  return result.sync;
}

const dirtyAlarm = "sync-changes";
function scheduleCloudPush() {
  if (!DEFAULT_SYNC_SERVER) return;
  void chrome.alarms.create(dirtyAlarm, { delayInMinutes: 0.5 });
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = undefined;
    void serial(async () => {
      await chrome.alarms.clear(dirtyAlarm);
      return runCloudSync(false);
    }).catch(() => {});
  }, 2500);
}

const loginAlarm = "shuttle-login-poll";
type PendingLogin = {
  codeLogin?:boolean;
  owner?: string;
  serverUrl: string;
  state: string;
  expires: number;
};
let fastLoginPoll: ReturnType<typeof setTimeout> | undefined;

async function clearPendingLogin() {
  clearTimeout(fastLoginPoll);
  await session.remove("pendingLogin");
  await chrome.alarms.clear(loginAlarm);
}

// A session-scoped handoff and a browser alarm survive MV3 worker suspension.
async function checkPendingLogin() {
  const { pendingLogin: pending } = (await session.get("pendingLogin")) as {
    pendingLogin?: PendingLogin;
  };
  if (!pending) {
    await clearPendingLogin();
    const cur = await readSyncState();
    if (cur.status === "signing-in")
      await writeSyncState({
        ...cur,
        status: "error",
        error: "Sign-in ended. Please try again.",
      });
    return;
  }
  const cur = await readSyncState();
  try {
    if (Date.now() >= pending.expires)
      throw Error("Sign-in timed out. Please try again.");
    if(pending.codeLogin&&cur.sessionId){await clearPendingLogin();return}
    const result = pending.codeLogin?await deviceRequest("poll",{proof:pending.state}).then(r=>({...r,done:!!r.sessionId})):await pollVibhavLogin(pending.serverUrl, pending.state);
    if (!result.done || !result.sessionId || !result.account) {
      clearTimeout(fastLoginPoll);
      fastLoginPoll = setTimeout(
        () => void serial(checkPendingLogin).catch(() => {}),
        2500,
      );
      return;
    }
    if (
      pending.owner &&
      (result.account.account_id !== pending.owner ||
        cur.account?.account_id !== pending.owner)
    )
      throw Error("Verification requires the same Vibhav account.");
    // What was blocked until now belongs to the account that was signed in.
    if (cur.sessionId && cur.account) await claimBlocks(cur.account.account_id);
    await writeSyncState({
      ...cur,
      serverUrl: pending.serverUrl,
      sessionId: result.sessionId,
      account: result.account,
      status: "syncing",
      error: "",
    });
    await clearPendingLogin();
    await runCloudSync(true);
  } catch (err) {
    // Transient networking errors can be retried by the existing alarm.
    if (
      Date.now() < pending.expires &&
      (err instanceof TypeError || err instanceof DOMException)
    )
      return;
    await clearPendingLogin();
    await writeSyncState({
      ...(await readSyncState()),
      status: "error",
      error: pending.owner
        ? "Verification failed. Sign in again with the same Vibhav account."
        : (err as Error).message,
    });
  }
}

async function recover() {
  const { state, pending } = (await local.get(["state", "pending"])) as {
    state?: Settings;
    pending?: Settings;
  };
  const s = migrate(pending || state || defaults);
  try {
    await reconcile(s);
  } catch (err) {
    if (!pending) throw err;
    const previous = migrate(state);
    await reconcile(previous);
    await publish(previous);
    return previous;
  }
  if (
    pending ||
    !state ||
    state.schema !== 1 ||
    state.lists === undefined ||
    state.harmful === undefined ||
    state.websiteRules === undefined || state.adLevel === undefined ||
    state.analysisLevel === undefined ||
    state.myFilters === undefined
  )
    await publish(s);
  return s;
}
async function transition(old: Settings, next: Settings) {
  await local.set({ pending: next });
  try {
    await reconcile(next);
    await publish(next);
  } catch (err) {
    await local.set({ pending: old });
    await reconcile(old);
    await publish(old);
    throw err;
  }
}
/** Old per-site profiles are now part of the website rules. */
async function joinProfiles(s: Settings) {
  const { localProfiles } = (await local.get("localProfiles")) as {
    localProfiles?: Record<string, { analysis: boolean; clean: boolean; identity: boolean }>;
  };
  if (!localProfiles) return s;
  let next = s;
  for (const [host, p] of Object.entries(localProfiles)) {
    const old = next.websiteRules[host];
    const value = { ...(old || { level: "Default", trackers: true }), analysis: p.analysis && old?.analysis !== false, clean: p.clean, identity: p.identity || !s.identity };
    try {
      next = change(next, { kind: "websiteRule", host, value });
    } catch {
      // A parent site already has a rule, and that rule stays.
    }
  }
  if (next !== s) await transition(s, next);
  await local.remove("localProfiles");
  return next;
}
async function handle(m: any) {
  const s = await recover();
  if (m.kind === "read") return s;
  let next: Settings;
  if (m.kind === "update") {
    try {
      next = await updated(s);
    } catch (err) {
      await local.set({ state: { ...s, error: String(err) } });
      throw err;
    }
  } else if (m.kind === "restore")
    next = { ...restore(s, m.value), pauseUntil: 0 };
  else next = change(s, m);
  // A new list must work before its address is saved, so read it first.
  if (m.kind === "source" && m.value !== false) {
    const url = new URL(m.url).href;
    const info = (await refreshSources({ ...next, sources: next.sources.map((x) => (x.url === url ? x : { ...x, on: false })) }, true))[url];
    if (info?.error && !info.date) throw Error(info.error);
    if (info?.title && !m.title) next = change(next, { kind: "source", url, title: info.title });
  }
  if (m.kind === "blockedSite" && m.value && typeof m.host === "string") {
    await clearHostBypassEverywhere(m.host.trim().toLowerCase());
  }
  await transition(s, next);
  if (m.kind === "power" || s.pauseUntil !== next.pauseUntil || s.adPause!==next.adPause)
    await scheduleResume(next);
  return next;
}
async function deviceRequest(action:string,body:object,sessionId?:string){
 const r=await fetch(DEFAULT_SYNC_SERVER+"/api/auth/device/"+action,{
  method:"POST",credentials:"omit",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),
  headers:{"Content-Type":"application/json",...(sessionId?{"X-Shuttle-Session":sessionId}:{})},body:JSON.stringify(body)});
 const result=await r.json();
 if(!r.ok)throw Error(result.error||"Unable to confirm this request.");
 return result;
}
async function deviceLogin(m:any){
 const cur=await readSyncState();
 if(m.action==="start"&&!cur.sessionId){
  const r=await deviceRequest("start",{});
  await session.set({pendingLogin:{state:r.proof,codeLogin:true,serverUrl:DEFAULT_SYNC_SERVER,expires:Date.parse(r.expires)}});
  await chrome.alarms.create(loginAlarm,{periodInMinutes:.5});
  clearTimeout(fastLoginPoll);
  fastLoginPoll=setTimeout(()=>void serial(checkPendingLogin).catch(()=>{}),2500);
  return {code:r.code,expires:r.expires};
 }
 if(!cur.sessionId||!["review","approve"].includes(m.action))throw Error("Reopen Account & Sync.");
 return deviceRequest(m.action,{code:m.code,review:m.review},cur.sessionId);
}

async function webControl(m:any){
 const cur=await readSyncState(),owner=cur.account?.account_id;
 if(!cur.sessionId||!owner||cur.serverUrl!==DEFAULT_SYNC_SERVER)throw Error();
 const {command,ticket}=m;
 if(typeof command!=="string"||typeof ticket!=="string")throw Error();
 const proof=await deviceRequest("consume",{command,ticket},cur.sessionId);
 if(proof.ok!==true||(await readSyncState()).sessionId!==cur.sessionId)throw Error();
 const [key,value,...extra]=command.split(":");
 if(extra.length)throw Error();
 if(key==="vpn"&&/^(connect|disconnect|smart|[a-z]{2}[0-9]{1,5})$/.test(value)){
  try{await vpnCommand(value)}catch{return {error:"Open Shuttle VPN to check device registration, agreements and location availability."};}
 }else if(command==="sync")await runCloudSync(false,undefined,true);
 else if(key==="syncPaused"&&["on","off"].includes(value)){
  const h=await getHistory(owner);h.syncPaused=value==="on";await putHistory(h,owner);if(!h.syncPaused)scheduleCloudPush();
 }else if(["cookies","ads","trackers","linkCleaner","analysis","identity","harmful","power"].includes(key)&&["on","off"].includes(value)){
  await handle({kind:key==="cookies"?"list":["ads","trackers"].includes(key)?"group":key,name:key,value:value==="on"});
 }else if(command!=="status")throw Error();
 const s=await recover(),vpn=await vpnCommand("status"),sync=await readSyncState();
 const pref=await local.get(["vpnRouteOwner","vpnRoute"]);
 if(sync.sessionId!==cur.sessionId)throw Error();
 return {version:chrome.runtime.getManifest().version,cookieDeclines:Number((await local.get("cookieDeclines")).cookieDeclines)||0,blocked:Number((await local.get("lifetimeBlocks")).lifetimeBlocks)||0,
 active:vpn.active,route:pref.vpnRouteOwner===owner?pref.vpnRoute:undefined,vpn:vpn.state,server:vpn.node,lastSync:sync.lastSync,syncFailed:sync.status==="error",syncPaused:!!(await getHistory(owner)).syncPaused,
 controls:{power:s.on,cookies:s.lists.includes("cookies"),ads:s.categories.includes("ads"),trackers:s.categories.includes("trackers"),linkCleaner:s.linkCleaner,analysis:s.analysis,identity:s.identity,harmful:s.harmful}};
}

watchDevices(serial);
let linkQueue=Promise.resolve();
chrome.runtime.onMessage.addListener((m, sender, respond) => {
  if(m?.kind==="identity-document"&&sender.id===chrome.runtime.id){void protect(sender).then(()=>respond(true),()=>respond(false));return true}
  if(m?.kind==="device-login"){
    if(sender.id!==chrome.runtime.id||sender.url?.split(/[?#]/)[0]!==chrome.runtime.getURL("dashboard.html"))return;
    serial(()=>deviceLogin(m)).then(respond,e=>respond({error:e.message}));return true;
  }
  if(m?.kind==="web-control"){
    if(sender.id!==chrome.runtime.id||sender.frameId!==0||!sender.tab||!/^https:\/\/shuttle\.vibhav(?:gpt\.com|\.app)\/dashboard(?:\.html)?(?:[?#]|$)/.test(sender.url||""))return;
    serial(()=>webControl(m)).then(respond,()=>respond({error:"Sign in to the same account in Shuttle and reload this page."}));return true;
  }
  if (m?.kind === "page-css") {
    if (sender.id === chrome.runtime.id) void pageCss(m, sender).catch(() => {});
    return;
  }
  if (m?.kind === "was-blocked") {
    if (sender.id === chrome.runtime.id && sender.tab?.id != null) respond(wereBlocked(sender.tab.id, m.urls));
    return;
  }
  // The picker saves what the user hid. A page can only name its own address here.
  if (m?.kind === "keep-hidden" || m?.kind === "show-again") {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !Array.isArray(m.selectors) || !m.selectors.length || m.selectors.length > 30) return;
    void serial(async () => {
      const host = hostname(new URL(sender.tab!.url!).hostname).replace(/^www\./, "");
      let s = await recover();
      const old = s;
      for (const selector of m.selectors)
        s = change(s, { kind: m.kind === "keep-hidden" ? "addFilter" : "removeFilter", value: host + "##" + String(selector) });
      await transition(old, s);
      return { ok: true };
    }).then(respond, (e) => respond({ error: (e as Error).message }));
    return true;
  }
  if(sender.id===chrome.runtime.id&&m?.type==="countLinks"){
    const v=m.values;
    if(Array.isArray(v)&&v.length===4&&v.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1e7)){
      linkQueue=linkQueue.then(async()=>{
        const previous=(await chrome.storage.local.get("linkTotals")).linkTotals as number[]|undefined;
        await chrome.storage.local.set({linkTotals:v.map((x,i)=>x+(previous?.[i]||0))});
      }).catch(()=>{});
      void linkQueue.then(()=>respond(true));return true;
    }
    return;
  }
  if (
    m.kind === "online" &&
    sender.id === chrome.runtime.id &&
    sender.frameId === 0
  ) {
    scheduleCloudPush();
    return;
  }
  if (m.kind === "desktop-document") {
    if (
      sender.id === chrome.runtime.id &&
      sender.tab?.id != null &&
      sender.documentId
    )
      void applyDesktopDocument(sender.tab.id, sender.documentId).catch(
        () => {},
      );
    return;
  }
  if (m.kind === "read-appearance" || m.kind === "save-appearance") {
    if (
      sender.id !== chrome.runtime.id ||
      sender.tab?.id == null ||
      sender.frameId !== 0
    )
      return;
    const key = "appearance:" + sender.tab.id;
    void serial(async () => {
      if (m.kind === "save-appearance") await session.set({ [key]: m.prefs });
      return { prefs: (await session.get(key))[key] };
    }).then(respond, () => respond({}));
    return true;
  }
  if (m.kind === "device-control") {
    if (
      sender.id !== chrome.runtime.id ||
      sender.url !== chrome.runtime.getURL("popup.html")
    )
      return;
    void serial(() => deviceCommand(m.tabId, m.action, m.profile)).then(
      (profile) => respond({ profile }),
      (err) => respond({ error: err.message }),
    );
    return true;
  }
  // Smart detection reports what it hid on a page.
  if (m.kind === "debug-log" && Array.isArray(m.entries)) {
    void serial(() => appendDebugLogs(m.entries));
    respond({ ok: true });
    return false;
  }
  // Allow content scripts on web tabs to request harmful-site interstitial navigation.
  if (
    m.kind === "block-tab" &&
    sender.tab?.id != null &&
    typeof m.url === "string"
  ) {
    const tabId = sender.tab.id;
    let host = "";
    try {
      host = new URL(m.url).hostname.toLowerCase().replace(/\.$/, "");
    } catch {
      respond({ redirected: false });
      return false;
    }
    void hasTabBypass(tabId, host).then((bypassed) => {
      if (bypassed) {
        respond({ bypassed: true });
        return;
      }
      securityEvent("Harmful site warning");
      void serial(() =>
        appendDebugLogs([
          {
            time: new Date().toISOString(),
            kind: "harmful",
            host,
            action: "Blocked harmful site",
            detail: `${m.verdict?.category || "Threat"} (score ${m.verdict?.score ?? 80})`,
          },
        ]),
      );
      const params = new URLSearchParams({
        url: m.url,
        host,
        score: String(m.verdict?.score ?? 80),
        risk: String(m.verdict?.risk ?? "high"),
        category: String(m.verdict?.category ?? "Harmful Site"),
        reasons: JSON.stringify(
          Array.isArray(m.verdict?.reasons) ? m.verdict.reasons : [],
        ),
      });
      void chrome.tabs
        .get(tabId)
        .then((tab) => {
          if (tab.url !== m.url || (tab.pendingUrl && tab.pendingUrl !== m.url))
            return respond({ redirected: false });
          return chrome.tabs
            .update(tabId, {
              url: chrome.runtime.getURL("blocked.html?" + params.toString()),
            })
            .then(() => respond({ redirected: true }));
        })
        .catch(() => respond({ redirected: false }));
    });
    return true;
  }

  if (sender.tab && !sender.url?.startsWith(chrome.runtime.getURL(""))) return;

  // The warning page does not know the address that Chrome turned away. See ledger.ts.
  if (m.kind === "listed-page" && sender.tab?.id != null) {
    void listedPage(sender.tab.id).then((url) => {
      if (url) {
        securityEvent("Harmful site warning");
        void serial(() => appendDebugLogs([{ time: new Date().toISOString(), kind: "harmful", host: new URL(url).hostname, action: "Blocked harmful site", detail: "Listed as harmful" }]));
      }
      respond({ url });
    });
    return true;
  }
  if (m.kind === "clear-debug-logs") {
    void serial(() => local.set({ debugLogs: [] })).then(() =>
      respond({ ok: true }),
    );
    return true;
  }
  if (m.kind === "bypass-harmful" && typeof m.host === "string") {
    const host = m.host.trim().toLowerCase().replace(/\.$/, "");
    const tabId = sender.tab?.id;
    const warning = chrome.runtime.getURL("blocked.html");
    if (
      tabId == null ||
      sender.id !== chrome.runtime.id ||
      sender.url?.split("?")[0] !== warning ||
      sender.frameId !== 0
    ) {
      respond({ error: "Reopen the warning in its original tab." });
      return false;
    }
    void serial(async () => {
      const target = new URL(
        new URL(sender.url!).searchParams.get("url") || "",
      );
      if (
        !["https:", "http:"].includes(target.protocol) ||
        target.username ||
        target.password ||
        target.hostname.toLowerCase().replace(/\.$/, "") !== host
      )
        throw Error("Invalid blocked destination.");
      const current = await chrome.tabs.get(tabId);
      if (current.url !== sender.url)
        throw Error("This warning is no longer active.");
      if (m.permanent)
        await handle({ kind: "unblockedSite", host, value: true });
      else await addTabBypass(tabId, host);
      const tab = await chrome.tabs.get(tabId);
      if (tab.url !== sender.url)
        throw Error("The tab changed. Open the original page again.");
      await chrome.tabs.update(tabId, { url: target.href });
      return { ok: true };
    }).then(respond, () =>
      respond({
        error:
          "Could not open this destination. Check the tab and your site permissions, then retry.",
      }),
    );
    return true;
  }

  if (m.kind === "vpn-bypass") {
    if (
      sender.id !== chrome.runtime.id ||
      sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL("dashboard.html")
    )
      return;
    editVpnBypass(m.owner, m.entry, m.remove === true,m.change,m.previous).then(respond, (e) =>
      respond({ error: e.message }),
    );
    return true;
  }
  if (m.kind === "vpn-command" || m.kind === "vpn-device-identity") {
    if (
      sender.id !== chrome.runtime.id ||
      !["popup.html", "dashboard.html"].some(
        (p) => sender.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL(p),
      )
    )
      return;
  }
  if (m.kind === "vpn-command") {
    vpnCommand(m.action,m.minutes).then(respond, (e) => respond({ error: e.message }));
    return true;
  }
  if (m.kind === "vpn-device-identity") {
    void serial(async () => {
      const { account, sessionId } = await readSyncState();
      if (!sessionId || !account) throw Error("Sign in first.");
      const key = "vpn-install:" + account.account_id;
      let identity = (await local.get(key))[key] as
        { id: string; proof: string } | undefined;
      if (!identity || m.replace === identity.id) {
        const proof = Array.from(
          crypto.getRandomValues(new Uint8Array(32)),
          (b) => b.toString(16).padStart(2, "0"),
        ).join("");
        identity = { id: crypto.randomUUID(), proof };
        await local.set({ [key]: identity });
      }
      return identity;
    }).then(respond, (err) => respond({ error: err.message }));
    return true;
  }
  if (m.kind === "history-control") {
    if (
      sender.url?.split(/[?#]/)[0] !== chrome.runtime.getURL("dashboard.html")
    )
      return;
    void serial(async () => {
      const owner = (await readSyncState()).account?.account_id;
      if (owner !== m.owner) throw Error("Account changed. Reopen Activity.");
      const h = await getHistory(owner);
      if (m.action === "record") h.since = m.value ? Date.now() : 0;
      if (m.action === "pause") h.syncPaused = Boolean(m.value);
      if (m.action === "share" && owner) {
        h.share = !!m.value;
        if (!h.share) h.others = {};
      }
      if (m.action === "name")
        h.name = String(m.value).trim().slice(0, 40) || browserName;
      if (m.action === "erase") {
        if (owner && (h.epoch || h.share || m.value === "all")) {
          const result = await runCloudSync(false, m.value, true);
          if (result.error || !result.sessionId)
            throw Error(
              result.error || "Sign in again to delete synced history.",
            );
          return { ok: true };
        }
        h.days = {};
        if (h.since) h.since = Date.now();
      }
      await putHistory(h, owner);
      if ((h.share && !h.syncPaused) || (m.action === "pause" && !m.value))
        scheduleCloudPush();
      return { ok: true };
    }).then(respond, (e) => respond({ error: e.message }));
    return true;
  }
  if (m.kind === "vibhav-sync-read") {
    readSyncState().then(
      (sync) => respond({ sync }),
      (err) => respond({ error: err.message }),
    );
    return true;
  }
  if (m.kind === "vibhav-set-server") {
    serial(async () => {
      const cur = await readSyncState();
      return writeSyncState({
        ...cur,
        serverUrl: normalizeServerUrl(m.serverUrl),
        error: "",
      });
    }).then(
      (sync) => respond({ sync }),
      (err) => respond({ error: err.message }),
    );
    return true;
  }
  if (m.kind === "vibhav-login-start") {
    serial(async () => {
      const { state, authUrl, sync } = await startVibhavLogin(
        m.verify ? DEFAULT_SYNC_SERVER : m.serverUrl,
        m.verify === true,
      );
      await session.set({
        pendingLogin: {
          owner: m.verify ? sync.account?.account_id : undefined,
          serverUrl: sync.serverUrl,
          state,
          expires: Date.now() + 10 * 60_000,
        },
      });
      await chrome.alarms.create(loginAlarm, {
        delayInMinutes: 0.5,
        periodInMinutes: 0.5,
      });
      try {
        await chrome.tabs.create({ url: authUrl });
      } catch (e) {
        await clearPendingLogin();
        await writeSyncState({
          ...sync,
          status: "error",
          error: "Could not open the sign-in tab.",
        });
        throw e;
      }
      clearTimeout(fastLoginPoll);
      fastLoginPoll = setTimeout(
        () => void serial(checkPendingLogin).catch(() => {}),
        2500,
      );
      return sync;
    }).then(
      (sync) => respond({ sync }),
      (err) => respond({ error: err.message }),
    );
    return true;
  }
  if (m.kind === "vibhav-sync-now") {
    serial(() => runCloudSync(Boolean(m.pull), undefined, true)).then(
      (sync) => respond({ sync }),
      (err) => respond({ error: err.message }),
    );
    return true;
  }
  if (m.kind === "vibhav-logout") {
    serial(async () => {
      if ((await local.get("vpnIntent")).vpnIntent)
        await vpnCommand("disconnect");
      await clearPendingLogin();
      return logoutVibhav();
    }).then(
      (sync) => respond({ sync }),
      (err) => respond({ error: err.message }),
    );
    return true;
  }

  serial(() => handle(m)).then(
    (s) => respond({ s }),
    (err) => respond({ error: err.message }),
  );
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  void session.remove("appearance:" + tabId);
  void forget(tabId);
  void serial(() => clearTabBypass(tabId));
});

watchRequests();
watchPopups();
chrome.storage.session.onChanged.addListener((c) => {
  if (c.vpnView) void showCounts();
});

/** Turn protection on or off for the site in a tab, then load it again. */
async function pauseSite(tab?: chrome.tabs.Tab) {
  if (tab?.id == null || !/^https?:/.test(tab.url || "")) return;
  const host = hostname(new URL(tab.url!).hostname);
  const s = await recover(), at = s.trusted.find((x) => covers(x, host));
  await handle({ kind: "trusted", host: at || host, value: !at });
  await chrome.tabs.reload(tab.id);
}
const pick = (tab?: chrome.tabs.Tab) =>
  tab?.id != null && chrome.tabs.sendMessage(tab.id, { kind: "open-picker" }, { frameId: 0 }).catch(() => {});
chrome.commands?.onCommand.addListener((name, tab) => {
  if (name === "hide-element") void pick(tab);
  if (name === "pause-site") void serial(() => pauseSite(tab)).catch(() => {});
});
chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "hide-element") void pick(tab);
  if (info.menuItemId === "pause-site") void serial(() => pauseSite(tab)).catch(() => {});
});
async function addMenus() {
  await chrome.contextMenus.removeAll();
  const documentUrlPatterns = ["http://*/*", "https://*/*"];
  chrome.contextMenus.create({ id: "hide-element", title: "Hide something on this page", contexts: ["page", "image", "link", "frame", "video"], documentUrlPatterns });
  chrome.contextMenus.create({ id: "pause-site", title: "Turn protection on or off for this site", contexts: ["page", "action"], documentUrlPatterns });
}

const resumeAlarm = "resume-blocker";
async function scheduleResume(state: Settings) {
  const times=[state.on?0:state.pauseUntil,state.adPause||0].filter(t=>t>0);
  if(times.length)await chrome.alarms.create(resumeAlarm,{when:Math.min(...times)});
  else await chrome.alarms.clear(resumeAlarm);
}
async function reconcilePause(){
  const state=await recover();
  let next=state;
  if(!state.on&&state.pauseUntil&&state.pauseUntil<=Date.now())next=change(next,{kind:"power",value:true});
  if(state.adPause&&state.adPause>0&&state.adPause<=Date.now())next=change(next,{kind:"adPause",value:null});
  if(next!==state)await transition(state,next);
  await scheduleResume(next);
}
async function pruneLocalHistory() {
  const key = "lastHistoryCleanup";
  const last = (await local.get(key))[key];
  if (last && Date.now() - Number(last) < 3600000) return;
  await serial(async () => {
    // Read activity records only. Page filter records are large and never expire.
    const ids = (await (local.getKeys?.() ?? local.get(null).then(Object.keys))).filter(
      (id) => id === "activity:local" || id.startsWith("activity:account:"),
    );
    const entries = await local.get(ids);
    for (const id of ids) {
      const account =
        id === "activity:local"
          ? undefined
          : id.slice("activity:account:".length);
      const h = await getHistory(account);
      if (JSON.stringify(h) !== JSON.stringify(entries[id]))
        await putHistory(h, account);
    }
    await local.set({ [key]: Date.now() });
  });
}
async function compatibility(){
 if(!DEFAULT_SYNC_SERVER.startsWith("https:")||!((await local.get("state")).state as Settings|undefined)?.automatic)return
 const prior=(await local.get("compat")).compat as {until:number}|undefined;
 if(prior&&prior.until>Date.now()+86400000)return
 const res=await fetch(DEFAULT_SYNC_SERVER+"/api/compatibility",{credentials:"omit",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)})
 if(!res.ok)return
 const text=await res.text()
 if(text.length>27000)return
 const d=JSON.parse(text)
 if(d.version===1&&Array.isArray(d.hosts)&&d.hosts.length<=100&&d.hosts.every((h:string)=>hostname(h)===h))
 await local.set({compat:{until:Date.now()+172800000,hosts:d.hosts}})
}
async function boot() {
  void compatibility().catch(()=>{});
  if(Object.keys((await recover()).relaxed).length)await handle({kind:"expireRules"});
  await reconcilePause();
  if ((await readSyncState()).status === "signing-in")
    await checkPendingLogin();
  if (!(await chrome.alarms.get("refresh")))
    await chrome.alarms.create("refresh", {
      delayInMinutes: 1440,
      periodInMinutes: 1440,
    });
  if ((await chrome.alarms.get(syncAlarm))?.periodInMinutes !== 5)
    await chrome.alarms.create(syncAlarm, {
      delayInMinutes: 5,
      periodInMinutes: 5,
    });
  void pruneLocalHistory().catch(() => {});
  if (DEFAULT_SYNC_SERVER) await runCloudSync(false).catch(() => {});
}
chrome.runtime.onInstalled.addListener(({ reason }) => {
  void addMenus().catch(() => {});
  void serial(async () => {
    // A new version can read a value that the old one never saved.
    if (reason === "update") await local.set({ cosmetic: pageView(await joinProfiles(await recover())) });
    if (reason === "install") {
      // The browser already tells every website these languages. Use them once here.
      const lists = regionsFor(await chrome.i18n.getAcceptLanguages().catch(() => []));
      const s = await recover();
      if (lists.length && !s.lists.length) await transition(s, { ...s, lists });
    }
    // Counts from the old CPU estimate are gone, and so is the old tab record.
    await local.remove(["efficiencyStats"]);
    await session.remove("seenTabRules");
    await boot();
  });
  if (reason === "install") {
    void local.set({ ui: { view: "simple" } });
    void chrome.tabs.create({
      url: chrome.runtime.getURL("dashboard.html#Welcome"),
    });
  }
});
import {discover} from "./vpnBrowser";
chrome.runtime.onStartup.addListener(() => {void discover();void serial(boot).then(()=>vpnCommand("boot")).catch(()=>{});});
chrome.alarms.onAlarm.addListener((a) => {
  if(a.name==="site-expiry")void serial(()=>handle({kind:"expireRules"}));
  if (a.name === loginAlarm) void serial(checkPendingLogin).catch(() => {});
  if (a.name === resumeAlarm) void serial(reconcilePause).catch(() => {});
  if (a.name === syncAlarm)void discover();
  if (a.name === syncAlarm) void pruneLocalHistory().catch(() => {});
  if (a.name === syncAlarm || a.name === dirtyAlarm)
    void serial(() => runCloudSync(false)).catch(() => {});
  if (a.name === "refresh")void compatibility().catch(()=>{});
  if (a.name === "refresh")
    void serial(async () => {
      const s = await recover();
      if (s.automatic) await transition(s, await updated(s, false));
    }).catch(() => {});
});
self.addEventListener("online",()=>{scheduleCloudPush();void vpnCommand("restore").catch(()=>{})});

void chrome.alarms.get("shuttle-schedule").then(a=>{if(!a) return chrome.alarms.create("shuttle-schedule",{periodInMinutes:1})});
void serial(reconcilePause);

// Reconcile on every worker start, including browser restart, reload and extension update.
void vpnCommand("startup").catch(() => {});
chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === "local" &&
    changes.vibhavSync &&
    (changes.vibhavSync.oldValue as { sessionId?: string } | undefined)
      ?.sessionId !==
      (changes.vibhavSync.newValue as { sessionId?: string } | undefined)
        ?.sessionId
  )
    {void discover(); void vpnCommand("startup").catch(() => {});}
});
chrome.permissions?.onAdded.addListener(()=>void discover());
chrome.permissions?.onRemoved.addListener((gone)=>{
  void discover();
  // Firefox lets the user take back the consent for account data. That ends the VPN and the login.
  if ((gone as { data_collection?: string[] }).data_collection?.length)
    void serial(async () => { await vpnCommand("disconnect"); await clearPendingLogin(); await logoutVibhav(); }).catch(() => {});
});
