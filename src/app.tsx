import {GlassSettings,useGlass} from "./Glass";
import {LinkTools} from "./LinkTools";
import {Notice} from "./Notice";
import { SiteHelpers, SiteRules } from "./SiteRules";
import { Breakdown, countOf, SiteSheet, useLedger } from "./SitePanel";
import { FilterLists } from "./FilterLists";
import { listsOf } from "./lists";
import { RequestLog } from "./RequestLog";
import { SecurityEvents } from "./SecurityEvents";
import { Setting, Switch, title } from "./ui";
import { Updates, UpdateNotice } from "./Updates";
import { DeviceControl } from "./DeviceControl";
import { AppearanceMenu } from "./AppearanceMenu";
import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Settings } from "./state";
import { covers } from "./state";
import { ActivityPanel } from "./ActivityPanel";
import { VpnPanel } from "./VpnPanel";
import { AccountPanel, useAccountTotal } from "./AccountPanel";
import type { DebugLogEntry } from "./worker";
import { emptySyncState, SYNC_ENABLED, type SyncState } from "./sync";
import { MAX_FILTER_TEXT, parseFilters } from "./filters";
import { Icon, type IconName } from "./icons";
import { AccentChoice, LayoutChoice, ThemeChoice } from "./choices";
import { Setup } from "./Setup";
import { PowerOrb, SimplePanel } from "./SimplePanel";
import { browserName, shortcutsPage } from "./target";
import { useView, type View } from "./view";
import { SearchBar, pointTo } from "./SearchBar";
import type { Found } from "./search";
import { useLiquid } from "./liquid";
import "./style.css";
import "./glass.css";

const popup = location.pathname.endsWith("popup.html");
import {PauseDialog,Remaining} from "./Duration";

declare const __LIST_COUNTS__: Record<string, number>;
const pages = [
  "Overview",
  "Protection",
  "Site Rules",
  "Filter Lists",
  "My Filters",
  "Harmful Sites",
  "Activity",
  "VPN & Devices",
  "Account & Sync",
  "Appearance",
  "About",
].filter((page) => SYNC_ENABLED || (page !== "Account & Sync" && page !== "VPN & Devices"));
/** The simple layout leaves these out of the menu. Links and the search bar still open them. */
const detailed = new Set(["Filter Lists", "My Filters", "Harmful Sites"]);
/** Old names still work in saved links and in open tabs. */
const renamed: Record<string, string> = { "Website Rules": "Site Rules", "Trusted Sites": "Site Rules", "Custom Rules": "My Filters" };

const navIconNames: Record<string, IconName> = {
  Overview: "overview",
  "Site Rules": "trustedSites",
  "My Filters": "customRules",
  Protection: "shieldCheck",
  "VPN & Devices": "vpn",
  "Harmful Sites": "harmful",
  "Filter Lists": "filterLists",
  Activity: "activity",
  "Account & Sync": "account",
  Appearance: "appearance",
  About: "about",
};

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function currentSection() {
  if (!popup && location.hash === "#Welcome") return "Welcome";
  let name = "";
  try {
    name = decodeURIComponent(location.hash.slice(1).split("~")[0]);
  } catch {}
  name = renamed[name] || name;
  return pages.includes(name) ? name : "Overview";
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className={"brand" + (compact ? " compact" : "")}>
      <img src="/icon48.png" width={compact ? 26 : 32} height={compact ? 26 : 32} alt="" />
      <span>
        Shuttle{!compact && <small className="byLine">by <img src="/vibhavgpt-logo.png" width="13" height="13" alt=""/> VibhavGPT</small>}
      </span>
    </span>
  );
}

function PowerHero({
  s,
  busy,
  bypassed,
  click,
}: {
  s: Settings;
  busy: boolean;
  bypassed: boolean;
  click: () => void;
}) {
  const filtering =
    s.identity ||
    s.lists.length > 0 ||
    s.categories.some((c) => c === "ads" || c === "trackers") ||
    s.custom.some((r) => !r.allow);
  const stateClass = s.on ? (bypassed ? "bypassed" : "live") : "idle";
  return (
    <section className={"powerCard " + stateClass}>
      <div className="powerCardLeft">
        <span className="statusBadge">
          <span className="statusDot" aria-hidden="true" />
          {!s.on
            ? "Paused"
            : bypassed
              ? "Site paused"
              : filtering
                ? "Active"
                : "No filters"}
        </span>
        <h1 aria-live="polite">
          {!s.on
            ? "Protection Off"
            : bypassed
              ? "Site paused"
              : filtering
                ? "Protected"
                : "No filters enabled"}
        </h1>
        <p>
          {!s.on
            ? "Press the power button to resume browser blocking."
            : bypassed
              ? "Other websites stay protected."
              : !filtering
                ? "Turn on a list in Filter Lists."
                : s.categories.includes("ads") &&
                    s.categories.includes("trackers")
                  ? "Blocking ads, trackers, and hidden page clutter."
                  : "Your selected filters are active."}
        </p>
      </div>
      <PowerOrb on={s.on} busy={busy} click={click} />
    </section>
  );
}

function MyFiltersEditor({
  s,
  save,
  busy,
}: {
  s: Settings;
  save: (kind: string, value?: any) => Promise<boolean>;
  busy: boolean;
}) {
  const [text, setText] = useState(s.myFilters);
  const [dirty, setDirty] = useState(false);
  const parsed = useMemo(() => parseFilters(text), [text]);
  useEffect(() => {
    if (!dirty) setText(s.myFilters);
  }, [s.myFilters, dirty]);
  const changed = text !== s.myFilters;
  return (
    <section className="settingsCard filterCard" aria-labelledby="myFiltersTitle">
      <h2 id="myFiltersTitle">My filters</h2>
      <p className="mutedCopy">
        One filter on each line. Shuttle uses the same syntax as other ad blockers and
        shows you the lines that it cannot use.
      </p>
      <label className="filterLabel" htmlFor="myFilters">
        Filter list
      </label>
      <textarea
        id="myFilters"
        className="filterEditor"
        spellCheck={false}
        value={text}
        maxLength={MAX_FILTER_TEXT}
        onChange={(e) => {
          setText(e.target.value);
          setDirty(true);
        }}
        placeholder={
          "! Examples\n||ads.example.com^\nnews.example.com##.sponsored-box"
        }
      />
      <div className="filterStats" role="status">
        <span>
          <b>{parsed.network.length}</b> blocking
        </span>
        <span>
          <b>{parsed.cosmetic.length}</b> hiding
        </span>
        <span className={parsed.problems.length ? "filterErrors" : ""}>
          <b>{parsed.problems.length}</b> not used
        </span>
        <span className="filterSize">
          {(text.length / 1024).toFixed(1)} KB of 100 KB
        </span>
      </div>
      {!!parsed.problems.length && (
        <ul className="filterProblems">
          {parsed.problems.slice(0, 6).map((problem) => (
            <li key={problem.line + "-" + problem.error}>
              <code>line {problem.line}</code> {problem.error}
            </li>
          ))}
          {parsed.problems.length > 6 && (
            <li>…and {parsed.problems.length - 6} more.</li>
          )}
        </ul>
      )}
      <div className="filterActions">
        <button
          type="button"
          className="btnPrimary"
          disabled={busy || !changed || text.length > MAX_FILTER_TEXT}
          onClick={async () => {
            if (await save("myFilters", text)) setDirty(false);
          }}
        >
          {busy ? "Saving…" : "Save filters"}
        </button>
        <button
          type="button"
          className="btnSecondary"
          disabled={busy || !changed}
          onClick={() => {
            setText(s.myFilters);
            setDirty(false);
          }}
        >
          Discard
        </button>
        <details className="filterHelp">
          <summary>Examples</summary>
          <dl>
            <dt>||ads.example.com^</dt><dd>Block a host and its subdomains</dd>
            <dt>@@||cdn.example.com^</dt><dd>Always allow a host</dd>
            <dt>||example.com/ad.js$script,domain=news.com</dt><dd>Block one script on one site</dd>
            <dt>||example.com^$popup</dt><dd>Close new tabs from this host</dd>
            <dt>||example.com^$important</dt><dd>Block it even when a list allows it</dd>
            <dt>*$removeparam=ref,domain=shop.com</dt><dd>Remove one part of an address</dd>
            <dt>news.com##.promo</dt><dd>Hide a box</dd>
            <dt>news.com#@#.promo</dt><dd>Stop hiding it</dd>
            <dt>news.com##div:has-text(Sponsored)</dt><dd>Hide a box that contains these words</dd>
            <dt>news.com##.label:upward(2)</dt><dd>Hide the box two levels above the label</dd>
            <dt>news.com##.wide:style(max-width: 60em)</dt><dd>Change the style of a box</dd>
            <dt>! note</dt><dd>A comment</dd>
          </dl>
        </details>
      </div>
    </section>
  );
}

function SettingsSheet({
  s,
  busy,
  run,
  openAccount,
  onClose,
  view,
  setView,
}: {
  view: View;
  setView: (v: View) => void;
  s: Settings;
  busy: boolean;
  run: (kind: string, value?: any) => Promise<boolean>;
  openAccount: () => void;
  onClose: () => void;
}) {
  return (
    <div className="sheetBackdrop" onClick={onClose}>
      <section
        className="toolSheet"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheetHead">
          <div>
            <h2>Settings</h2>
            <small>How Shuttle looks. The dashboard has the rest.</small>
          </div>
          <button
            type="button"
            className="iconBtn"
            aria-label="Close Settings"
            onClick={onClose}
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="sheetSection">
          <span className="sheetLabel">Layout</span>
          <div className="segmentedRow" role="group" aria-label="Layout">
            {(["simple", "full"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
                {title(v)}
              </button>
            ))}
          </div>
        </div>

        <div className="sheetSection">
          <span className="sheetLabel">Shuttle theme</span>
          <div className="segmentedRow" role="group" aria-label="Shuttle theme">
            {(["system", "light", "dark"] as const).map((t) => (
              <button
                key={t}
                type="button"
                disabled={busy}
                aria-pressed={s.theme === t}
                onClick={() => void run("theme", t)}
              >
                {title(t)}
              </button>
            ))}
          </div>
        </div>

        <div className="sheetSection">
          <span className="sheetLabel">Accent color</span>
          <AccentChoice value={s.accent} busy={busy} pick={(v) => void run("accent", v)} />
        </div>

        <div className="sheetRow">
          <span>Reduce motion</span>
          <Switch
            on={s.reduced}
            label="Reduce motion"
            disabled={busy}
            click={() => void run("reduced", !s.reduced)}
          />
        </div>

        <div className="sheetSection">
          <GlassSettings />
        </div>

        <div className="sheetFooter">
          {SYNC_ENABLED && (
            <button type="button" className="btnSecondary" onClick={openAccount}>
              Account &amp; Sync
            </button>
          )}
          <button type="button" className="btnPrimary" onClick={onClose}>
            Done
          </button>
        </div>
      </section>
    </div>
  );
}

function App() {
  useGlass();
  const [s, set] = useState<Settings | null>(null);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [page, go] = useState(currentSection);
  const [pauseOpen,setPauseOpen]=useState<false|"ads"|"all">(false);

  const { ready, view, setup, save: saveView } = useView();
  // The search bar can open a setting that the simple layout hides. Then this page shows everything.
  const [reveal, setReveal] = useState("");
  const simple = view === "simple" && (popup || reveal !== page);
  const setView = (v: View) => {
    setReveal("");
    void saveView({ view: v });
    if (!popup && v === "simple" && detailed.has(page)) location.hash = "Overview";
  };
  const navLens = useLiquid<HTMLElement>(16, 26);
  const [vpnOpen, setVpnOpen] = useState(false);
  const [vpnCollapsed, setVpnCollapsed] = useState(false);
  const [activeSheet, setActiveSheet] = useState<
    null | "device" | "appearance" | "settings" | "site"
  >(null);

  const [site, setSite] = useState("");
  const [term, search] = useState("");
  const [input, write] = useState("");
  const [old, edit] = useState("");
  const [allow, mode] = useState(false);
  const [harmfulAction, setHarmfulAction] = useState<"block" | "unblock">("block");
  const [notice, note] = useState("");
  const [signNote, inform] = useState("");
  const [reloadReady,retainReload]=useState(false);
  useEffect(()=>{if(notice)retainReload(true)},[notice]);
  const [debugLogs, setDebugLogs] = useState<DebugLogEntry[]>([]);
  const [logFilter, setLogFilter] = useState("all");
  const [logQuery, setLogQuery] = useState("");
  const [lifetimeBlocks, setLifetimeBlocks] = useState(0);
  const [syncState, setSyncState] = useState<SyncState>(emptySyncState);
  const accountBlocks = useAccountTotal(syncState.sessionId ? syncState.account?.account_id : undefined);
  const [vpnWarning, setVpnWarning] = useState("");
  const [activeTabId, setActiveTabId] = useState<number | undefined>(undefined);
  const ledger = useLedger(popup ? activeTabId : undefined);

  const send = async (m: any) => {
    wait(true);
    fail("");
    note("");
    try {
      const r = await chrome.runtime.sendMessage(m);
      if (!r?.s)
        throw Error(
          r?.error || "Shuttle did not answer. Reopen the extension.",
        );
      set(r.s);
      if (
        [
          "power",
          "trusted",
          "custom",
          "category",
          "group",
          "identity",
          "analysis",
          "linkCleaner",
          "harmful",
          "blockedSite",
          "unblockedSite",
          "list",
          "adLevel",
          "siteSwitch",
          "websiteRule",
          "source",
        ].includes(m.kind)
      )
        note(popup && site ? "Changes applied." : "Saved. Reload open pages to see the change.");
      if (m.kind === "update") note("Your filters are up to date.");
      if (m.kind === "myFilters") note("Filters saved.");
      if(m.kind==="adPause"&&m.value===null)note("Ad Block resumed.");
      if (m.kind === "reset") note("All settings reset.");
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  };

  // On a phone the menu is one long line, and in a low window it scrolls. Keep the open page in view.
  useEffect(() => {
    const item = document.querySelector<HTMLElement>(".dashSidebar nav [aria-current]"), line = item?.parentElement;
    if (!item || !line) return;
    const a = item.getBoundingClientRect(), b = line.getBoundingClientRect();
    line.scrollLeft += a.left + a.width / 2 - b.left - b.width / 2;
    line.scrollTop += a.top + a.height / 2 - b.top - b.height / 2;
  }, [page, view, !s]);
  useEffect(() => {
    void send({ kind: "read" });
    void chrome.storage.local
      .get([
        "debugLogs",
        "lifetimeBlocks",
        "vibhavSync",
        "vpnRecovery",
        "vpnPanelCollapsed",
      ])
      .then((d) => {
        setVpnWarning(String(d.vpnRecovery || ""));
        if (typeof d.vpnPanelCollapsed === "boolean")
          setVpnCollapsed(d.vpnPanelCollapsed);
        if (typeof d.lifetimeBlocks === "number")
          setLifetimeBlocks(d.lifetimeBlocks);
        if (d.vibhavSync) {
          setSyncState({ ...emptySyncState, ...d.vibhavSync });
        }
        if (!popup && Array.isArray(d.debugLogs)) setDebugLogs(d.debugLogs);
      });

    const sync = (
      c: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area !== "local") return;
      if (c.vpnRecovery) setVpnWarning(String(c.vpnRecovery.newValue || ""));
      if (typeof c.vpnPanelCollapsed?.newValue === "boolean")
        setVpnCollapsed(c.vpnPanelCollapsed.newValue);
      if (c.state?.newValue) set(c.state.newValue as Settings);
      if (typeof c.lifetimeBlocks?.newValue === "number")
        setLifetimeBlocks(c.lifetimeBlocks.newValue);
      if (c.vibhavSync?.newValue) {
        setSyncState({ ...emptySyncState, ...c.vibhavSync.newValue });
      }
      if (!popup && Array.isArray(c.debugLogs?.newValue))
        setDebugLogs(c.debugLogs.newValue as DebugLogEntry[]);
    };
    chrome.storage.onChanged.addListener(sync);

    if (popup)
      void chrome.tabs
        .query({ active: true, currentWindow: true })
        .then(([tab]) => {
          if (!tab?.url || !/^https?:/.test(tab.url)) return;
          setActiveTabId(tab.id);
          setSite(new URL(tab.url).hostname);
        });
    return () => chrome.storage.onChanged.removeListener(sync);
  }, []);

  const [bypassed,setBypassed]=useState(false);
  useEffect(()=>{
 if(!popup||!site||!syncState.account)return;
 const key="vpnDirect:"+syncState.account.account_id;
 const refresh=()=>void chrome.storage.local.get([key,"vpnIntent"]).then(d=>setBypassed(!!d.vpnIntent&&Array.isArray(d[key])&&d[key].includes(site)));
 refresh();
 const listener=(c:Record<string,unknown>)=>{if(c[key]||c.vpnIntent)refresh()};
 chrome.storage.onChanged.addListener(listener);
 return()=>chrome.storage.onChanged.removeListener(listener)
 },[site,syncState.account?.account_id]);
  const showVpnPanel = SYNC_ENABLED && (Boolean(syncState.sessionId) || !vpnCollapsed);

  useEffect(() => {
    document.documentElement.dataset.theme = s?.theme || "system";
    document.documentElement.dataset.reduced = String(Boolean(s?.reduced));
    document.documentElement.style.setProperty(
      "--chosen",
      s?.accent || "#2455c7",
    );
    document.body.className = popup
      ? simple
        ? "popup simple"
        : showVpnPanel
          ? "popup expanded"
          : "popup compact"
      : "dashboard";
  }, [s?.theme, s?.reduced, s?.accent, showVpnPanel, simple]);

  useEffect(() => {
    const navigate = () => {
      const next = currentSection();
      go(next);
      setReveal((x) => (x === next ? x : ""));
      if (!popup && !location.hash.includes("~")) window.scrollTo(0, 0);
      search("");
      write("");
      edit("");
      note("");
      fail("");
      mode(false);
      setHarmfulAction("block");
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  const nav = (p: string) => {
    location.hash = encodeURIComponent(p);
  };
  const openFound = (x: Found) => {
    if (x.host) return void (location.hash = encodeURIComponent(x.page) + "~" + encodeURIComponent(x.host));
    setReveal(x.page);
    nav(x.page);
    if (x.name !== x.page) setTimeout(() => pointTo(x.name), 80);
  };
  const dashboard = (p="Overview",focus="")=>{
 const base=chrome.runtime.getURL("dashboard.html"),url=base+"#"+encodeURIComponent(p)+(focus?"~"+encodeURIComponent(focus):"");
 void chrome.tabs.query({url:base+"*"}).then(async tabs=>{
 const tab=tabs.find(t=>t.url?.startsWith(base));
 if(tab?.id){await chrome.tabs.update(tab.id,{active:true,url});await chrome.windows.update(tab.windowId,{focused:true})}
 else await chrome.tabs.create({url})
 }).catch(()=>chrome.tabs.create({url}));
 };
 useEffect(()=>{
 if(popup||!s)return;
 function focusRow(){requestAnimationFrame(()=>{
 const label=location.hash.split("~")[1];
 if(!label)return;
 const target=Array.from(document.querySelectorAll<HTMLElement>("button[aria-label]")).find(x=>encodeURIComponent(x.ariaLabel||x.getAttribute("aria-label")||"")===label);
 if(target){target.scrollIntoView({block:"center"});target.focus({preventScroll:true});target.closest(".row")?.classList.add("spotlight")}
 })}
 focusRow();window.addEventListener("hashchange",focusRow);return()=>window.removeEventListener("hashchange",focusRow)
 },[page,!!s]);

  const setVpnPanelDismissed = (collapsed: boolean) => {
    setVpnCollapsed(collapsed);
    void chrome.storage.local.set({ vpnPanelCollapsed: collapsed });
  };

  const feedback = (
    <>
      <Notice warning title="Action unavailable" message={error}>
        <button type="button" onClick={()=>send({kind:"read"})}>Recheck</button>
      </Notice>
      <Notice message={notice} onDismiss={()=>note("")}>
          {popup && site && activeTabId !== undefined && (
            <button
              type="button"
              className="reloadAction"
              onClick={async () => {
                try {
                  const [tab] = await chrome.tabs.query({
                    active: true,
                    currentWindow: true,
                  });
                  if (
                    tab?.id !== activeTabId ||
                    !tab.url ||
                    new URL(tab.url).hostname !== site
                  ) {
                    note("Open Shuttle on the website again.");
                    return;
                  }
                  await chrome.tabs.reload(tab.id!);
                  window.close();
                } catch {
                  fail(browserName + " could not reload this tab.");
                }
              }}
            >
              Reload tab
            </button>
          )}
      </Notice>
    </>
  );

  if (!s || !ready) {
    return (
      <main className="loadingShell">
        <Brand />
        {error ? feedback : <p role="status">Checking your filters…</p>}
      </main>
    );
  }

  const run = (kind: string, value?: any, extra = {}) =>
    send({ kind, value, ...extra });

  const inherited =
    s.trusted.find((h) => h !== site && covers(h, site)) ||
    s.trusted.find((h) => h === site);
  const adBlockOn = s.categories.includes("ads");
  const trackerOn = s.categories.includes("trackers");
  const levelText = {
    Low: "Low blocks ad requests only.",
    Medium: "Medium also hides ads in the page and closes pop-ups.",
    High: "High also removes cookie notices, sign-up boxes and ad-blocker warnings.",
  };
  const annoyancesOn = s.lists.filter((x) => !x.startsWith("region-")).length;
  const packagedLists = [...["ads", "trackers", "malvertising"].filter((x) => s.categories.includes(x)), ...s.lists].flatMap(listsOf);
  const listsInUse = packagedLists.length + s.sources.filter((x) => x.on).length;
  const filtersInUse = packagedLists.reduce((n, id) => n + (__LIST_COUNTS__[id] || 0), 0);
  const adModes=<div className="segmentedRow adModes" role="group" aria-label="Ad Block level">
    {["Low","Medium","High"].map(label=><button key={label} disabled={busy||!s.on||!adBlockOn} aria-pressed={s.adLevel===label} onClick={()=>void run("adLevel",label)}>{label}</button>)}
  </div>;

  const openPicker = async () => {
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab?.id) throw Error();
      const res = await chrome.tabs.sendMessage(
        tab.id,
        { kind: "open-picker" },
        { frameId: 0 },
      );
      if (!res?.opened) throw Error();
      window.close();
    } catch {
      fail("Reload this website to start selecting elements.");
    }
  };

  /* ===================== CHROME EXTENSION POPUP (TWO-PANEL) ===================== */
  if (popup) {
    const blockedHere = countOf(ledger);
    const featureRows: Array<{
      id: string;
      icon: IconName;
      name: string;
      hint: string;
      checked: boolean;
      disabled: boolean;
      onToggle: () => void;
    }> = [
      {
        id: "adBlock",
        icon: "adBlock",
        name: "Ad Block",
        hint: s.adLevel==="Low"?"Ad requests only":s.adLevel==="Medium"?"Ads, pop-ups and empty boxes":"Also cookie and sign-up boxes",
        checked: adBlockOn&&!s.adPause,
        disabled: busy || !s.on,
        onToggle: () => s.adPause?void run("adPause",null):adBlockOn?setPauseOpen("ads"):void run("group",true,{name:"ads"}),
      },
      {
        id:"analysis",icon:"analysis",name:"Intelligent Analysis",
        hint:s.adPause?"Paused with Ad Block":adBlockOn?"Finds ads that no list knows":"Needs Ad Block",
        checked:adBlockOn&&s.analysis&&!s.adPause,disabled:busy||!s.on||!adBlockOn||!!s.adPause,
        onToggle:()=>void run("analysis",!s.analysis),
      },
      {
        id: "trackers",
        icon: "tracker",
        name: "Tracker Block",
        hint: "Analytics, pixels and link pings",
        checked: trackerOn,
        disabled: busy || !s.on,
        onToggle: () => void run("group", !trackerOn, { name: "trackers" }),
      },
      {
        id: "identity",
        icon: "identity",
        name: "Identity Protection",
        hint: "Other sites get no cookies",
        checked: s.identity,
        disabled: busy || !s.on,
        onToggle: () => void run("identity", !s.identity),
      },
      {
        id: "harmful",
        icon: "harmful",
        name: "Harmful Site Blocker",
        hint: "Warns before scam pages",
        checked: s.harmful,
        disabled: busy || !s.on,
        onToggle: () => void run("harmful", !s.harmful),
      },
      {
        id: "cookies",
        icon: "cookie",
        name: "Cookie Notices",
        hint: "Hides or declines consent boxes",
        checked: adBlockOn && !s.adPause && s.lists.includes("cookies"),
        disabled: busy || !s.on || !adBlockOn || !!s.adPause,
        onToggle: () => void run("list", !s.lists.includes("cookies"), { name: "cookies" }),
      },
      {
        id: "linkCleaner",
        icon: "linkCleaner",
        name: "Link Cleaner",
        hint: "Removes tracking codes",
        checked: s.linkCleaner,
        disabled: busy || !s.on,
        onToggle: () => void run("linkCleaner", !s.linkCleaner),
      },
    ];

    const sitePause = inherited && inherited !== site ? "Manage" : inherited ? "Resume here" : "Pause on this site";
    const pauseSite = () => (inherited && inherited !== site ? dashboard("Site Rules", inherited) : void run("trusted", !inherited, { host: site }));
    const pick = (id: string, label: string) => {
      const { name, icon, checked, disabled, onToggle } = featureRows.find((x) => x.id === id)!;
      return { name, label, icon, on: checked && s.on, disabled, toggle: onToggle };
    };
    const status = !s.on ? "Protection is off" : inherited ? "Paused here" : "Protected";

    return (
      <main className={"popupShell " + (simple ? "simple" : showVpnPanel ? "twoPanel" : "singlePanel")}>
        <header className="popupHeader">
          {simple && vpnOpen ? <button type="button" className="backBtn" onClick={() => setVpnOpen(false)}><Icon name="chevronLeft" size={16} />Back</button> : <Brand compact />}<UpdateNotice compact/>{reloadReady&&!notice&&site&&activeTabId!==undefined&&<button className="reloadAction" onClick={()=>note("Reload this page to apply your changes.")}>Reload</button>}
          <div className="popupHeaderActions">
            {!simple && SYNC_ENABLED && !showVpnPanel && (
              <button
                type="button"
                className="reopenVpnBtn"
                aria-label="VPN"
                onClick={() => setVpnPanelDismissed(false)}
                title="Show Shuttle VPN"
              >
                <Icon name="vpn" size={14} />
                <span>VPN · Sign in</span>
              </button>
            )}
            {simple ? (
              <button type="button" className="iconBtn" aria-label="Settings" onClick={() => setActiveSheet("settings")}><Icon name="settings" size={17} /></button>
            ) : (
            <button
              type="button"
              className={"pauseAction" + (!s.on ? " paused" : "")}
              disabled={busy}
              aria-haspopup="dialog"
              onClick={() =>
                s.on ? setPauseOpen("all") : void run("power", true)
              }
            >
              <Icon name={s.on ? "pause" : "play"} size={13} />
              <span>{s.on ? "Pause" : "Resume"}</span>
            </button>
            )}
          </div>
        </header>

        {pauseOpen&&<PauseDialog ads={pauseOpen==="ads"} busy={busy} close={()=>setPauseOpen(false)} save={async minutes=>{
          if(await (pauseOpen==="ads"?run("adPause",minutes):run("power",false,{minutes}))){
            setPauseOpen(false);note(minutes?"Paused for "+minutes+" minutes.":"Paused indefinitely");
          }
        }}/>}
        {!s.on&&<div className="pauseBanner"><Remaining end={s.pauseUntil}/> <button onClick={()=>setPauseOpen("all")}>Change duration</button></div>}

        <Notice title="VPN status" message={vpnWarning} warning/>
        {simple && (vpnOpen ? (
          <div className="popupGrid">
            <VpnPanel key={syncState.sessionId || "signed-out"} sync={syncState} popupMode openAccount={() => dashboard("Account & Sync")} manage={() => dashboard("VPN & Devices")} />
          </div>
        ) : (
          <>
            <SimplePanel
              on={s.on && !inherited}
              status={status}
              detail={!site ? "Open a website to see what Shuttle blocks" : <><b title={site}>{site}</b>{s.on && !inherited && <> · {blockedHere ? blockedHere.toLocaleString() + " blocked" : "nothing blocked yet"}</>}</>}
              busy={busy}
              power={() => (!s.on ? void run("power", true) : inherited ? pauseSite() : setPauseOpen("all"))}
              site={site && s.on ? { label: sitePause, disabled: busy, click: pauseSite } : undefined}
              tiles={[pick("adBlock", "Ads"), pick("trackers", "Trackers"), pick("cookies", "Cookie boxes"), pick("harmful", "Scam pages")]}
              vpn={showVpnPanel}
              signedIn={Boolean(syncState.sessionId)}
              openVpn={() => setVpnOpen(true)}
            />
            {feedback}
          </>
        ))}
        {!simple && <div className="popupGrid">
          {/* LEFT PANEL: Browsing protection */}
          <section className="protectionPanel" aria-label="Browsing protection">
            <div className="panelLabelRow">
              <span className="panelEyebrow">Browsing protection</span>
              <h1 className="srOnly">
                {!s.on ? "Protection Off" : inherited ? "Site paused" : "Protected"}
              </h1>
              <span
                className={
                  "statusChip " + (!s.on ? "off" : inherited ? "paused" : "live")
                }
              >
                <span className="dot" aria-hidden="true" />
                {!s.on ? "Paused" : inherited ? "Site paused" : "Protected"}
              </span>
            </div>

            <section className="siteCard" aria-label="Current site">
              <div className="siteSummary">
                <div className="siteMeta">
                  <strong className="siteHost" title={site || "New tab"}>
                    {bypassed?"VPN bypass · ":""}{site || "New tab"}
                  </strong>
                  <small>{!site ? "Shuttle works on websites" : !s.on ? "Protection is off" : inherited ? "Protection is off on this site" : blockedHere ? blockedHere.toLocaleString() + " blocked on this page" : "Nothing blocked yet"}</small>
                </div>
                {site && (
                  <button
                    type="button"
                    className={"sitePauseBtn" + (inherited ? " active" : "")}
                    disabled={busy || !s.on}
                    onClick={() =>
                      inherited && inherited !== site
                        ? dashboard("Site Rules",inherited)
                        : void run("trusted", !inherited, { host: site })
                    }
                  >
                    {inherited
                      ? inherited === site
                        ? "Resume here"
                        : "Manage"
                      : "Pause on this site"}
                  </button>
                )}
              </div>
              {site && !inherited && s.on && <Breakdown entry={ledger} open={() => setActiveSheet("site")} />}
            </section>

            <div className="featureList" role="list" aria-label="Core protections">
              {featureRows.map((item) => {
                return (
                  <div
                    key={item.id}
                    role="listitem"
                    className="featureRow"
                  >
                    <div className="featureRowMain">
                      <span
                        className={
                          "featureIconBox" + (item.checked && !item.disabled ? " on" : "")
                        }
                      >
                        <Icon name={item.icon} size={15} />
                      </span>
                      <div className="featureRowText">
                        <span className="featureRowName">{item.name}</span>
                        {item.id==="adBlock"&&s.adPause?<small><Remaining end={s.adPause}/> <button onClick={()=>setPauseOpen("ads")}>Change duration</button> <button disabled={busy} onClick={()=>void run("adPause",null)}>Resume</button></small>:<small>{item.hint}</small>}
                      </div>
                      <button type="button" className="expandBtn" aria-label={item.name+" settings"} onClick={()=>dashboard(item.id==="harmful"?"Harmful Sites":item.id==="cookies"?"Filter Lists":"Protection",item.id==="cookies"?"Cookie notices":item.name)}><Icon name="settings" size={15}/></button>
                      <Switch
                        label={item.name}
                        on={item.checked}
                        disabled={item.disabled}
                        click={item.onToggle}
                      />
                    </div>
                    {item.id==="adBlock" && adModes}
                  </div>
                );
              })}
            </div>

            {feedback}
            {s.error && (
              <button
                type="button"
                className="updateWarning"
                onClick={() => dashboard("Filter Lists")}
              >
                Review filter update
              </button>
            )}
          </section>

          {/* RIGHT PANEL: SHUTTLE VPN (MIDNIGHT NAVY) */}
          {showVpnPanel && (
            <VpnPanel
              key={syncState.sessionId || "signed-out"}
              sync={syncState}
              popupMode
              openAccount={() => dashboard("Account & Sync")}
              manage={() => dashboard("VPN & Devices")}
              onDismiss={() => setVpnPanelDismissed(true)}
            />
          )}
        </div>}

        <nav ref={navLens} className="popupBottomNav" aria-label="Quick tools">
          <button
            type="button"
            disabled={!site || !!inherited || busy || !s.on}
            onClick={openPicker}
          >
            <Icon name="hideElement" size={16} />
            <span>Hide Element</span>
          </button>
          {!simple && <button
            type="button"
            onClick={() => setActiveSheet("device")}
          >
            <Icon name="deviceControl" size={16} />
            <span>Device Control</span>
          </button>}
          <button
            type="button"
            onClick={() => setActiveSheet("appearance")}
          >
            <Icon name="appearance" size={16} />
            <span>Appearance</span>
          </button>
          <button type="button" onClick={() => dashboard("Overview")}>
            <Icon name="dashboard" size={16} />
            <span>Dashboard</span>
          </button>
          {!simple && <button type="button" onClick={() => setActiveSheet("settings")}>
            <Icon name="settings" size={16} />
            <span>Settings</span>
          </button>}
        </nav>

        {/* MODAL SHEETS FOR BOTTOM NAV */}
        <DeviceControl
          tabId={activeTabId}
          supported={Boolean(site && activeTabId != null)}
          open={activeSheet === "device"}
          onClose={() => setActiveSheet(null)}
        />
        <AppearanceMenu
          tabId={activeTabId}
          supported={Boolean(site && activeTabId != null)}
          open={activeSheet === "appearance"}
          onClose={() => setActiveSheet(null)}
        />
        {activeSheet === "site" && site && (
          <SiteSheet s={s} site={site} entry={ledger} busy={busy} run={run} rules={() => dashboard("Site Rules", site.replace(/^www\./, ""))} onClose={() => setActiveSheet(null)} />
        )}
        {activeSheet === "settings" && (
          <SettingsSheet
            s={s}
            busy={busy}
            run={run}
            view={view}
            setView={(v) => { setView(v); setVpnOpen(false); }}
            openAccount={() => dashboard("Account & Sync")}
            onClose={() => setActiveSheet(null)}
          />
        )}
      </main>
    );
  }

  /* ===================== CHROME EXTENSION DASHBOARD ===================== */
  const saved = s.custom;
  const visible = saved
    .filter((r) => r.host.includes(term.trim().toLowerCase()))
    .sort((a, b) => a.host.localeCompare(b.host));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      await run("custom", true, {
        host: input,
        old,
        allow,
      })
    ) {
      write("");
      edit("");
    }
  };

  const blockedList = (s.blockedSites || [])
    .filter((h) => h.includes(term.trim().toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
  const unblockedList = (s.unblockedSites || [])
    .filter((h) => h.includes(term.trim().toLowerCase()))
    .sort((a, b) => a.localeCompare(b));

  const addHarmful = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      await run(
        harmfulAction === "block" ? "blockedSite" : "unblockedSite",
        true,
        { host: input, old },
      )
    ) {
      write("");
      edit("");
    }
  };

  const filteredLogs = debugLogs.filter((entry) => {
    if (logFilter !== "all" && entry.kind !== logFilter) return false;
    const q = logQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.host.toLowerCase().includes(q) ||
      entry.action.toLowerCase().includes(q) ||
      entry.detail.toLowerCase().includes(q)
    );
  });

  const exportCsv = () => {
    const esc = (v: string) => '"' + String(v || "").replace(/"/g, '""') + '"';
    const header = "time,kind,host,action,detail\n";
    const rows = filteredLogs
      .map((e) =>
        [e.time, e.kind, e.host, e.action, e.detail].map(esc).join(","),
      )
      .join("\n");
    downloadBlob(
      "shuttle-page-cleanup.csv",
      header + rows,
      "text/csv;charset=utf-8",
    );
  };

  const exportJson = () => {
    downloadBlob(
      "shuttle-page-cleanup.json",
      JSON.stringify(filteredLogs, null, 2),
      "application/json;charset=utf-8",
    );
  };

  if (page === "Welcome") {
    return (
      <>
        <Setup
          s={s} busy={busy} run={run} view={view} setView={setView}
          vpn={!vpnCollapsed} setVpn={(on) => setVpnPanelDismissed(!on)}
          signedIn={Boolean(syncState.sessionId)}
          brand={<Brand />}
          moved={() => { note(""); fail(""); }}
          finish={() => {
            void saveView({ setup: true });
            history.replaceState(null, "", "#Overview");
            go("Overview");
            note("");
            fail("");
            window.scrollTo(0, 0);
          }}
        >
          <AccountPanel compact syncState={syncState} setSyncState={setSyncState} onNotice={inform} onError={fail} />
        </Setup>
        <Notice warning title="Action unavailable" message={error} />
        <Notice message={signNote} onDismiss={() => inform("")} />
      </>
    );
  }

  return (
    <div className="dashShell">
      <aside className="dashSidebar">
        <Brand />
        <nav aria-label="Dashboard">
          {pages.filter((p) => view !== "simple" || !detailed.has(p)).map((p) => (
            <button
              type="button"
              aria-current={page === p ? "page" : undefined}
              key={p}
              onClick={() => nav(p)}
            >
              <Icon name={navIconNames[p] || "overview"} size={17} />
              <span>{p}</span>
            </button>
          ))}
        </nav>
        <div className="segmentedRow layoutSwitch" role="group" aria-label="Layout">
          {(["simple", "full"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{title(v)}</button>)}
        </div>
        <div className="sidebarFooter">
          <UpdateNotice/><small>Shuttle {chrome.runtime.getManifest().version}</small>
          <small>by <img src="/vibhavgpt-logo.png" width="13" height="13" alt=""/> VibhavGPT</small>
        </div>
      </aside>

      <main className="dashMain">
        <SearchBar s={s} pages={pages} icons={navIconNames} open={openFound} />
        <header className="dashHeader">
          <div>
            {view === "simple" && detailed.has(page) && <button type="button" className="backLink" onClick={() => nav("Overview")}><Icon name="chevronLeft" size={15} />Overview</button>}
            <h1>{page}</h1>
          </div>
          {page !== "Overview" && (
            <span className={"statusChip " + (s.on ? "live" : "off")}>
              <span className="dot" aria-hidden="true" />
              {s.on ? "Protection on" : "Protection off"}
            </span>
          )}
        </header>

        {feedback}

        {page === "Site Rules" && <SiteRules s={s} busy={busy} run={run} sync={syncState} />}
        {page === "Filter Lists" && <FilterLists s={s} busy={busy} run={run} open={nav} />}
        {page === "VPN & Devices" && (
          <VpnPanel
            key={syncState.sessionId || "dash-vpn"}
            sync={syncState}
            openAccount={() => nav("Account & Sync")}
          />
        )}

        {page === "Overview" && (
          <div className="dashStack">
            {!setup && (
              <section className="settingsCard welcomeCard">
                <Setting name="Make Shuttle yours" about="Choose your colors, a Simple or Full layout and what to block. It takes a minute.">
                  <button type="button" className="btnSecondary" onClick={() => void saveView({ setup: true })}>Not now</button>
                  <button type="button" className="btnPrimary" onClick={() => nav("Welcome")}>Set up</button>
                </Setting>
              </section>
            )}
            <PowerHero
              s={s}
              bypassed={false}
              busy={busy}
              click={() => void run("power", !s.on)}
            />

            <div className={"kpiGrid" + (simple ? " two" : "")} role="group" aria-label="Protection summary">
              <button type="button" className="kpiCard" onClick={() => nav("Activity")}>
                <small>Blocked so far</small>
                <strong>{(accountBlocks ?? lifetimeBlocks).toLocaleString()}</strong>
                <span>{accountBlocks === undefined ? "Requests, counted in this browser" : "On your account, in all your browsers"}</span>
              </button>
              {!simple && <>
              <button type="button" className="kpiCard" onClick={() => nav("Filter Lists")}>
                <small>Filters in use</small>
                <strong>{filtersInUse.toLocaleString()}</strong>
                <span>{listsInUse} {listsInUse === 1 ? "list" : "lists"} on</span>
              </button>
              <button type="button" className="kpiCard" onClick={() => nav("Protection")}>
                <small>Ad Block</small>
                <strong>{adBlockOn ? s.adLevel : "Off"}</strong>
                <span>{s.analysis && adBlockOn ? "With Intelligent Analysis" : "Intelligent Analysis is off"}</span>
              </button>
              </>}
              <button type="button" className="kpiCard" onClick={() => nav("Site Rules")}>
                <small>Sites with their own rules</small>
                <strong>{new Set([...s.trusted, ...Object.keys(s.websiteRules)]).size}</strong>
                <span>{s.trusted.length ? s.trusted.length + " with protection off" : "Every site is protected"}</span>
              </button>
            </div>

            <section className="settingsCard">
              <h2>Quick controls</h2>
              <Setting name="Ad Block" about={levelText[s.adLevel]}>{adModes}</Setting>
              <Setting name="Cookie Notices" about="Hides consent boxes, or answers them with the least tracking.">
                <Switch label="Cookie Notices" on={s.lists.includes("cookies")} disabled={busy || !s.on || !adBlockOn} click={() => void run("list", !s.lists.includes("cookies"), { name: "cookies" })} />
              </Setting>
              <Setting name="Harmful Site Blocker" about="Warns you before scam and lookalike pages.">
                <Switch label="Harmful Site Blocker" on={s.harmful} disabled={busy || !s.on} click={() => void run("harmful", !s.harmful)} />
              </Setting>
            </section>

            {!simple && <>
            <ActivityPanel key={syncState.account?.account_id||"guest"} owner={syncState.account?.account_id}/>

            <div className="quickNavGrid">
              {SYNC_ENABLED && <button type="button" className="quickNavCard" onClick={() => nav("VPN & Devices")}>
                <div>
                  <b>Shuttle VPN &amp; Devices</b>
                  <small>VPN locations, devices, and monthly allowance</small>
                </div>
                <Icon name="chevronRight" size={16} />
              </button>}
              <button type="button" className="quickNavCard" onClick={() => nav("Site Rules")}>
                <div>
                  <b>Fix or tune a website</b>
                  <small>Allow ads, turn protection off or block more on one site</small>
                </div>
                <Icon name="chevronRight" size={16} />
              </button>
            </div>
            </>}
          </div>
        )}

        {page === "Protection" && (
          <div className="dashStack">
            <section className="settingsCard">
              <Setting name="Global protection" about="Turns every filter and page helper on or off">
                <Switch on={s.on} label="Global protection" disabled={busy} click={() => void run("power", !s.on)} />
              </Setting>
            </section>
            <section className="settingsCard">
              <h2>Ads</h2>
              <Setting name="Ad Block" about="Blocks ad requests, closes ad pop-ups and removes empty boxes">
                <Switch label="Ad Block" on={adBlockOn} disabled={!s.on || busy} click={() => void run("group", !adBlockOn, { name: "ads" })} />
              </Setting>
              <Setting name="Level" about={levelText[s.adLevel]}>{adModes}</Setting>
              {!simple && <Setting name="Intelligent Analysis" about="Finds sponsored boxes that no list knows, by their labels, size and links">
                <Switch label="Intelligent Analysis" on={adBlockOn && s.analysis} disabled={!s.on || !adBlockOn || busy} click={() => void run("analysis", !s.analysis)} />
              </Setting>}
              <Setting name="Cookie notices, chat bubbles and more" about={annoyancesOn ? annoyancesOn + " of 5 annoyance lists are on" : "Five optional lists for things that get in the way"}>
                <button type="button" className="btnSecondary" onClick={() => nav("Filter Lists")}>Choose lists</button>
              </Setting>
              {!simple && <SiteHelpers s={s} busy={busy} run={run} />}
            </section>
            <section className="settingsCard">
              <h2>Privacy</h2>
              <Setting name="Tracker Block" about="Stops analytics scripts, hidden pixels and link pings">
                <Switch label="Tracker Block" on={trackerOn} disabled={busy || !s.on} click={() => void run("group", !trackerOn, { name: "trackers" })} />
              </Setting>
              <Setting name="Identity Protection" about="Removes cookies and referrers from requests to other sites, and declines optional cookies. Some embedded sign-ins need it off.">
                <Switch label="Identity Protection" on={s.identity} disabled={busy || !s.on} click={() => void run("identity", !s.identity)} />
              </Setting>
              {!simple && <Setting name="Do-not-sell signal" about="Tells every site not to sell or share your data, and turns off ad topics in the browser">
                <Switch label="Do-not-sell signal" on={s.signals} disabled={busy || !s.on} click={() => void run("signals", !s.signals)} />
              </Setting>}
              <Setting name="Link Cleaner" about="Removes tracking codes from links that you open, copy or paste">
                <Switch label="Link Cleaner" on={s.linkCleaner} disabled={busy || !s.on} click={() => void run("linkCleaner", !s.linkCleaner)} />
              </Setting>
              {!simple && s.on && s.linkCleaner && <LinkTools />}
            </section>
            <section className="settingsCard">
              <h2>Safety</h2>
              <Setting name="Harmful Site Blocker" about="Checks addresses and pages in your browser for lookalike names, fake alerts and unsafe forms">
                <Switch label="Harmful Site Blocker" on={s.harmful} disabled={busy || !s.on} click={() => void run("harmful", !s.harmful)} />
              </Setting>
            </section>
            {!simple && <section className="settingsCard">
              <h2>Toolbar and keyboard</h2>
              <Setting name="Count on the icon" about="Shows how many requests Shuttle blocked on the page">
                <Switch label="Count on the icon" on={s.badge} disabled={busy} click={() => void run("badge", !s.badge)} />
              </Setting>
              <Setting name="Keyboard shortcuts" about="Alt+Shift+H hides something on the page. Alt+Shift+S turns protection on or off for the site.">
                {shortcutsPage && <button type="button" className="btnSecondary" onClick={() => void chrome.tabs.create({ url: shortcutsPage })}>Change</button>}
              </Setting>
            </section>}
          </div>
        )}

        {page === "Harmful Sites" && (
          <div className="dashStack">
            <section className="settingsCard">
              <div className="row">
                <span>
                  <h2>Harmful Site Blocker</h2>
                  <small>
                    Warns you before pages that copy a known brand, use lookalike
                    addresses, show fake virus alerts or send passwords unsafely.
                    Every check runs in your browser.
                  </small>
                </span>
                <Switch
                  label="Harmful Site Blocker"
                  on={s.harmful}
                  disabled={busy || !s.on}
                  click={() => void run("harmful", !s.harmful)}
                />
              </div>
            </section>

            <form className="settingsCard inlineFormCard" onSubmit={addHarmful}>
              <label>
                Website address
                <input
                  value={input}
                  onChange={(e) => write(e.target.value)}
                  placeholder="https://suspicious.example.com"
                  required
                />
              </label>
              <label>
                Action
                <select
                  value={harmfulAction}
                  onChange={(e) =>
                    setHarmfulAction(e.target.value as "block" | "unblock")
                  }
                >
                  <option value="block">Always warn</option>
                  <option value="unblock">Never warn</option>
                </select>
              </label>
              <button type="submit" className="btnPrimary" disabled={busy}>
                {old
                  ? "Save changes"
                  : harmfulAction === "block"
                    ? "Block site"
                    : "Allow site"}
              </button>
              {old && (
                <button
                  type="button"
                  className="btnSecondary"
                  onClick={() => {
                    edit("");
                    write("");
                  }}
                >
                  Cancel
                </button>
              )}
            </form>

            <input
              className="searchInput"
              aria-label="Search harmful and unblocked sites"
              placeholder="Search saved hostnames"
              value={term}
              onChange={(e) => search(e.target.value)}
            />

            <section className="settingsCard">
              <h2>Blocked sites · {(s.blockedSites || []).length}</h2>
              {blockedList.map((host) => (
                <div className="row" key={"b-" + host}>
                  <span>
                    <b>{host}</b>
                    <small>Shows a warning page, also on subdomains</small>
                  </span>
                  <div className="rowControls">
                    <button
                      type="button"
                      className="btnSecondary"
                      disabled={busy}
                      onClick={() => void run("unblockedSite", true, { host })}
                    >
                      Unblock
                    </button>
                    <button
                      type="button"
                      className="btnSecondary"
                      disabled={busy}
                      onClick={() => void run("blockedSite", false, { host })}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {!blockedList.length && (
                <p className="mutedCopy">
                  {term
                    ? "No matching blocked sites."
                    : "None yet. Shuttle still warns you by itself."}
                </p>
              )}
            </section>

            <section className="settingsCard">
              <h2>Allowed sites · {(s.unblockedSites || []).length}</h2>
              {unblockedList.map((host) => (
                <div className="row" key={"u-" + host}>
                  <span>
                    <b>{host}</b>
                    <small>Never shows a warning</small>
                  </span>
                  <div className="rowControls">
                    <button
                      type="button"
                      className="btnSecondary"
                      disabled={busy}
                      onClick={() => void run("blockedSite", true, { host })}
                    >
                      Block again
                    </button>
                    <button
                      type="button"
                      className="btnSecondary"
                      disabled={busy}
                      onClick={() => void run("unblockedSite", false, { host })}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {!unblockedList.length && (
                <p className="mutedCopy">
                  {term
                    ? "No matching unblocked sites."
                    : "None yet."}
                </p>
              )}
            </section>
            <SecurityEvents />
          </div>
        )}

        {page === "My Filters" && (
          <div className="dashStack">
            <MyFiltersEditor s={s} save={run} busy={busy} />
            <form className="settingsCard inlineFormCard" onSubmit={add}>
              <label>
                Website address
                <input
                  value={input}
                  onChange={(e) => write(e.target.value)}
                  placeholder="https://news.example.com"
                  required
                />
              </label>
              <label>
                Action
                <select
                  value={allow ? "allow" : "block"}
                  onChange={(e) => mode(e.target.value === "allow")}
                >
                  <option value="block">Block everywhere</option>
                  <option value="allow">Allow everywhere</option>
                </select>
              </label>
              <button type="submit" className="btnPrimary" disabled={busy}>
                {old ? "Save changes" : "Add host"}
              </button>
              {old && (
                <button
                  type="button"
                  className="btnSecondary"
                  onClick={() => {
                    edit("");
                    write("");
                  }}
                >
                  Cancel
                </button>
              )}
            </form>

            <section className="settingsCard">
              <h2>
                Blocked and allowed hosts · {saved.length}
              </h2>
              <input
                className="searchInput"
                aria-label="Search entries"
                placeholder="Search saved entries"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
              {visible.map((r) => (
                <div className="row" key={r.host}>
                  <span>
                    <b>{r.host}</b>
                    <small>
                      {r.allow ? "Always allowed" : "Always blocked"}
                    </small>
                  </span>
                  <div className="rowControls">
                    <button
                      type="button"
                      className="btnSecondary"
                      onClick={() => {
                        edit(r.host);
                        write(r.host);
                        mode(r.allow);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btnSecondary"
                      disabled={busy}
                      onClick={() =>
                        void run("custom", false, {
                          host: r.host,
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {!visible.length && (
                <p className="mutedCopy">
                  {term ? "No matching hostnames." : "No hosts yet. Add one here, or use Allow in the panel and in Live requests."}
                </p>
              )}
            </section>
          </div>
        )}

        {page === "Activity" && (
          <div className="dashStack">
            <RequestLog s={s} busy={busy} run={run} />
            <ActivityPanel key={syncState.account?.account_id||"guest"} owner={syncState.account?.account_id}/>
            <section className="settingsCard debugLogCard" aria-label="Page cleanup log">
              <div className="cardHeader">
                <div>
                  <h2>Page cleanup · {filteredLogs.length}</h2>
                  <small>
                    What Shuttle hid, closed or declined inside pages. The last 300 events stay in this browser.
                  </small>
                </div>
                <div className="rowControls">
                  <button
                    type="button"
                    className="btnSecondary"
                    disabled={!filteredLogs.length}
                    onClick={exportJson}
                  >
                    Download JSON
                  </button>
                  <button
                    type="button"
                    className="btnSecondary"
                    disabled={!filteredLogs.length}
                    onClick={exportCsv}
                  >
                    Download CSV
                  </button>
                  <button
                    type="button"
                    className="btnSecondary"
                    disabled={!debugLogs.length}
                    onClick={async () => {
                      await chrome.runtime.sendMessage({
                        kind: "clear-debug-logs",
                      });
                      setDebugLogs([]);
                    }}
                  >
                    Clear logs
                  </button>
                </div>
              </div>
              <div className="debugControls">
                <select
                  aria-label="Filter the cleanup log by type"
                  value={logFilter}
                  onChange={(e) => setLogFilter(e.target.value)}
                >
                  <option value="all">All events</option>
                  <option value="ad">Ads hidden</option>
                  <option value="gap">Ad spaces collapsed</option>
                  <option value="cookie">Cookies declined</option>
                  <option value="anti-adblock">Anti-adblock walls</option>
                  <option value="tracker">Trackers cleaned</option>
                  <option value="harmful">Harmful sites</option>
                </select>
                <input
                  aria-label="Search the cleanup log"
                  placeholder="Filter by domain or action…"
                  value={logQuery}
                  onChange={(e) => setLogQuery(e.target.value)}
                />
              </div>
              {filteredLogs.length ? (
                <ul className="debugList">
                  {filteredLogs.slice(0, 80).map((entry, idx) => (
                    <li key={entry.time + "-" + idx}>
                      <span className={"logTag " + entry.kind}>{entry.kind}</span>
                      <span className="logMain">
                        <b>{entry.action}</b> on <code>{entry.host}</code>
                        {entry.detail ? <small>{entry.detail}</small> : null}
                      </span>
                      <time>{new Date(entry.time).toLocaleTimeString()}</time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mutedCopy">
                  Nothing yet. Events appear here while you browse.
                </p>
              )}
            </section>

            <section className="settingsCard">
              <div className="row">
                <span>
                  <b>Keep a local change log</b>
                  <small>Last 40 setting changes. Entries omit website names.</small>
                </span>
                <Switch
                  label="Keep a local change log"
                  on={s.logging}
                  disabled={busy}
                  click={() => void run("logging", !s.logging)}
                />
              </div>
              <h2>Recent changes</h2>
              {s.history.map((v, i) => (
                <p key={i} className="historyLine">
                  {v}
                </p>
              ))}
              {!s.history.length && <p className="mutedCopy">No changes recorded.</p>}
              <button
                type="button"
                className="btnSecondary"
                disabled={busy || !s.history.length}
                onClick={() => void run("clear")}
              >
                Clear history
              </button>
            </section>
          </div>
        )}

        {page === "Account & Sync" && (
          <AccountPanel
            syncState={syncState}
            setSyncState={setSyncState}
            onNotice={note}
            onError={fail}
          />
        )}

        {page === "Appearance" && (
          <div className="dashStack">
          <section className="settingsCard">
            <h2>Layout</h2>
            <LayoutChoice value={view} pick={setView} />
          </section>
          <section className="settingsCard">
            <h2>Color theme</h2>
            <ThemeChoice value={s.theme} busy={busy} pick={(v) => void run("theme", v)} />
          </section>
          <section className="settingsCard">
            <h2>Color and motion</h2>
            <div className="row accentRow">
              <label htmlFor="accent">
                <b>Accent color</b>
                <small>Used across switches, active states, and highlights.</small>
              </label>
              <div className="rowControls">
                <AccentChoice value={s.accent} busy={busy} pick={(v) => void run("accent", v)} />
                <code>{s.accent}</code>
                <input
                  id="accent"
                  type="color"
                  value={s.accent}
                  onChange={(e) => void run("accent", e.target.value)}
                />
                <button
                  type="button"
                  className="btnSecondary"
                  disabled={busy || s.accent === "#2455c7"}
                  onClick={() => void run("accent", "#2455c7")}
                >
                  Reset
                </button>
              </div>
            </div>
            <div className="row">
              <span>
                <b>Reduce motion</b>
                <small>Disables orbital and transition animations across Shuttle.</small>
              </span>
              <Switch
                on={s.reduced}
                label="Reduce motion"
                disabled={busy}
                click={() => void run("reduced", !s.reduced)}
              />
            </div>
          </section>
          <section className="settingsCard">
            <h2>Panel</h2>
            {SYNC_ENABLED && !syncState.sessionId && (
              <Setting name="VPN in the panel" about="Turn this off if you only want ad blocking">
                <Switch label="VPN in the panel" on={!vpnCollapsed} click={() => setVpnPanelDismissed(!vpnCollapsed)} />
              </Setting>
            )}
            <GlassSettings />
          </section>
          </div>
        )}

        {page === "About" && (
          <div className="dashStack">
            <section className="settingsCard">
              <div className="cardHeader">
                <div>
                  <h2>Shuttle {chrome.runtime.getManifest().version}</h2>
                  <small>
                    For {browserName} ·
                    By Vibhav Thoota, VibhavGPT
                  </small>
                </div>
                <button
                  type="button"
                  className="btnSecondary"
                  onClick={() => nav("Welcome")}
                >
                  Run setup again
                </button>
              </div>
            </section>
            <Updates s={s} apply={(value) => send({ kind: "restore", value })} />

            <section className="settingsCard">
              <h2>Privacy &amp; Source</h2>
              <p className="mutedCopy">
                Your settings, filters and logs stay in this browser. Filter updates come
                from the public list servers, and the request carries nothing about you.
                Shuttle sends no browsing history and no analytics.{" "}
                {SYNC_ENABLED
                  ? "If you sign in, VibhavGPT sync stores your settings. Daily activity needs a separate permission."
                  : "This build has no account server."}
              </p>
              <div className="aboutLinks">
                <a
                  href="https://shuttle.vibhavgpt.com/policies.html#privacy"
                  target="_blank"
                  rel="noreferrer"
                >
                  Privacy policy ↗
                </a>
                <a
                  href="/notices/SECURITY.md"
                  target="_blank"
                  rel="noreferrer"
                >
                  Security policy ↗
                </a>
                <a
                  href="https://shuttle.vibhavgpt.com/download.html"
                  target="_blank"
                  rel="noreferrer"
                >
                  Downloads ↗
                </a>
                <a href="mailto:support@vibhavgpt.com">support@vibhavgpt.com</a>
              </div>
            </section>

            <section className="settingsCard">
              <h2>Reset settings</h2>
              <p className="mutedCopy">
                Restore every protection, filter, site rule, and appearance setting
                to its default. This cannot be undone.
              </p>
              <button
                type="button"
                className="btnDanger"
                disabled={busy}
                onClick={async () => {
                  if (
                    confirm(
                      "Reset all Shuttle settings? Site rules, added lists and My filters will be removed.",
                    ) &&
                    (await run("reset"))
                  )
                    note("All settings reset. Reload open pages to apply them.");
                }}
              >
                Reset all settings
              </button>
            </section>

            <section className="settingsCard">
              <h2>Credits &amp; licensing</h2>
              <p className="mutedCopy">
                Copyright © 2026 Vibhav Thoota, VibhavGPT. Shuttle is free software under the GNU
                GPL, version 3. You may share and change it under that licence. It comes with no
                warranty. The filter engine and its page scripts include code from uBlock Origin by
                Raymond Hill and contributors. Filters come from uBlock Origin, EasyList,
                EasyPrivacy, the regional EasyList projects and HaGeZi’s Multi NORMAL list, each
                under its own licence. The source of every release is on the Shuttle website.
              </p>
              <div className="aboutLinks">
              <a
                href="https://easylist.to/pages/licence.html"
                target="_blank"
                rel="noreferrer"
              >
                EasyList licensing ↗
              </a>{" "}
              <a href="/notices/LICENSE.txt" target="_blank" rel="noreferrer">GNU GPL ↗</a>{" "}
              <a href="/notices/THIRD-PARTY.md" target="_blank" rel="noreferrer">All credits ↗</a>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
