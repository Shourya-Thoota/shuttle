import { watchLinks } from "./links";
import "./reader";
import { observePage, type DebugEvent } from "./analysis";
import { watchYouTubePlayer } from "./youtube";
import { configurePicker, openPicker } from "./picker";
import { evaluateDocument, evaluateUrl, type ThreatVerdict } from "./harmful";
import { antiAdblock, gap, inferred, picked } from "./layout";
import { ownSelectors, pageHosts, siteFilters, siteLevel, siteStorageKeys, type SiteFilters, type View } from "./page";

let sheet: CSSStyleSheet | undefined;
let generation = 0;
let analysisKey = "";
let stopAnalysis: (() => void) | undefined;
let playerKey = "";
let stopPlayer: (() => void) | undefined;
let harmfulCheckedDom = false;
let harmfulBlocked = false;

// The page that ends a sign-in takes the theme chosen in Shuttle.
if (window === window.top && location.pathname === "/api/auth/callback" && /^shuttle\.vibhav(?:gpt\.com|\.app)$/.test(location.hostname))
  void chrome.storage.local.get("state").then(({ state }) => {
    const theme = (state as { theme?: string } | undefined)?.theme;
    if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  });

// Batch debug log events so rapid DOM changes don't spam the service worker.
const logQueue: (DebugEvent & { host: string; time: string })[] = [];
let logTimer = 0;
function reportDebug(ev: DebugEvent) {
  if (logQueue.length >= 25) return;
  logQueue.push({
    ...ev,
    host: location.hostname,
    time: new Date().toISOString(),
  });
  if (!logTimer) {
    logTimer = window.setTimeout(() => {
      logTimer = 0;
      const batch = logQueue.splice(0);
      if (batch.length)
        void chrome.runtime
          .sendMessage({ kind: "debug-log", entries: batch })
          .catch(() => {});
    }, 900);
  }
}

function triggerBlock(verdict: ThreatVerdict) {
  if (harmfulBlocked || window !== window.top) return;
  harmfulBlocked = true;
  // Never stop the document before the per-tab decision. A stopped parser cannot resume.
  const prevVis = document.documentElement?.style.visibility || "";
  if (document.documentElement)
    document.documentElement.style.visibility = "hidden";
  chrome.runtime
    .sendMessage({ kind: "block-tab", url: location.href, verdict })
    .then((res) => {
      if (!res?.redirected && document.documentElement) {
        harmfulBlocked = false;
        document.documentElement.style.visibility = prevVis;
      }
    })
    .catch(() => {
      if (document.documentElement)
        document.documentElement.style.visibility = prevVis;
    });
}

function checkHarmful(s?: View) {
  if (window !== window.top || harmfulBlocked || !s?.on || s.harmful === false)
    return;
  const h = location.hostname.toLowerCase();
  const matches = (domain: string) => h === domain || h.endsWith("." + domain);
  if (s.trusted.some(matches)) return;
  const blockedSites = s.blockedSites || [];
  const unblockedSites = s.unblockedSites || [];

  const urlVerdict = evaluateUrl(location.href, blockedSites, unblockedSites);
  if (urlVerdict.blocked) {
    triggerBlock(urlVerdict);
    return;
  }

  const runDomCheck = () => {
    if (harmfulBlocked || harmfulCheckedDom) return;
    harmfulCheckedDom = true;
    const domVerdict = evaluateDocument(location.href, document, unblockedSites);
    if (domVerdict.blocked) triggerBlock(domVerdict);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", runDomCheck, { once: true });
  } else {
    runDomCheck();
  }
}

let stopLinks: (() => void) | undefined;
function apply(s: View | undefined, site: SiteFilters) {
  checkHarmful(s);
  const { host: h, top } = pageHosts();
  const matches = (domain: string) => h === domain || h.endsWith("." + domain);
  const { enabled, rule, level, on } = siteLevel(s, top);
  if (enabled && s?.linkCleaner && rule?.clean !== false) stopLinks ??= watchLinks();
  else { stopLinks?.(); stopLinks = undefined; }
  const { special, known: knownList, mine } = ownSelectors(s, h, top, site);
  const trackersOn = enabled && !!s?.categories.includes("trackers");
  const sensitive=s?.compatSkip||/(?:^|\/)(?:login|signin|checkout|payment|auth|cart)(?:\/|$)/i.test(location.pathname)
  const ads=!!on&&!!s?.analysis&&rule?.analysis!==false&&level!=="Low"&&!sensitive
  const trackers=ads&&rule?.trackers!==false&&trackersOn;
  const cookieNotices = enabled && !!s?.cookies && !sensitive;
  const antiAdblockOn = !!on&&level==="High"&&!sensitive;
  configurePicker(enabled, !!s?.reduced);
  const known = knownList.join(", ");
  const key = JSON.stringify([
    enabled,
    known,
    mine,
    s?.analysisLevel,
    ads,
    trackers,
    cookieNotices,
    antiAdblockOn,
  ]);
  if (key !== analysisKey) {
    stopAnalysis?.();
    stopAnalysis = undefined;
    analysisKey = key;
    if (sheet)
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (item) => item !== sheet,
      );
    sheet = undefined;
    if (enabled) {
      sheet = new CSSStyleSheet();
      // Insert each selector by itself. One invalid custom selector must not
      // disable the shipped rules or the rest of the user's list.
      const add = (rule: string) => {
        try {
          sheet?.insertRule(rule);
        } catch {
          /* The browser rejected this selector. Keep the other rules. */
        }
      };
      for (const selector of knownList)
        add(selector + "{display:none!important}");
      for (const selector of mine)
        add(selector + "{display:none!important}");
      add(
        `[${picked}],[${inferred}],[${antiAdblock}]{display:none!important}`,
      );
      // Aggressively collapse empty ad wrappers so no blank vertical gaps remain.
      add(
        `[${gap}]{display:none!important;height:0!important;min-height:0!important;max-height:0!important;margin:0!important;padding:0!important;border:0!important;overflow:hidden!important}`,
      );
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      if (known || ads || trackers || cookieNotices || antiAdblockOn)
        stopAnalysis = observePage(
          ads,
          trackers,
          cookieNotices,
          antiAdblockOn,
          known,
          reportDebug,
          s?.analysisLevel,
        );
    }
  }
  const player =
    special?.[0]==="youtube" &&
    (matches("youtube.com") || matches("youtube-nocookie.com"));
  const nextPlayerKey = player ? "on" : "";
  if (nextPlayerKey !== playerKey) {
    stopPlayer?.();
    playerKey = nextPlayerKey;
    stopPlayer = player ? watchYouTubePlayer() : undefined;
  }
}
const loadView=async()=>{
 const stamp=++generation;
 const data=await chrome.storage.local.get(["cosmetic","compat",...siteStorageKeys(pageHosts().host)]);
 if(stamp!==generation)return;
 const view=data.cosmetic as View|undefined;
 const compat=data.compat as {until:number;hosts:string[]}|undefined;
 if(view?.automatic&&compat&&compat.until>Date.now()&&compat.hosts.includes(location.hostname))view.compatSkip=true
 apply(view,siteFilters(data,pageHosts().host));
};
chrome.storage.onChanged.addListener((c,area)=>{
 if(area==="local"&&(c.cosmetic||c.compat))void loadView();
});
void loadView();
window.addEventListener("popstate",()=>void loadView());
(window as any).navigation?.addEventListener("navigatesuccess",()=>void loadView());

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id || window !== window.top) return;
  if (m.kind === "open-picker") {
    if (openPicker()) return void reply({ opened: true });
    // Right after an install or a page load the settings can still be on their way.
    let tries = 0;
    const again = setInterval(() => {
      const opened = openPicker();
      if (!opened && ++tries < 15) return;
      clearInterval(again);
      reply({ opened });
    }, 100);
    return true;
  }
  if (m.kind === "activity-document")
    reply({ host: location.hostname, start: performance.timeOrigin });
});


if(window===window.top)window.addEventListener("online",()=>{if(chrome.runtime?.id)void chrome.runtime.sendMessage({kind:"online"}).catch(()=>{})});

// Only the top-level account page can relay single-use server-authorized commands.
if(window===window.top&&/^https:\/\/shuttle\.vibhav(?:gpt\.com|\.app)$/.test(location.origin)&&/^\/dashboard(?:\.html)?$/.test(location.pathname)){
 window.addEventListener("message",async e=>{
  if(e.source!==window||e.origin!==location.origin||e.data?.type!=="shuttle-control"||typeof e.data.id!=="string")return;
  const {id,command,ticket}=e.data;
  const result=await chrome.runtime.sendMessage({kind:"web-control",command,ticket}).catch(()=>({error:"Reload this page."}));
  window.postMessage({type:"shuttle-result",id,result},location.origin);
 });
}
