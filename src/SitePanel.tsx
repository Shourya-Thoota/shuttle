// What Shuttle blocked on the page in the current tab, and the controls for that site.
import { useEffect, useState } from "react";
import { Icon } from "./icons";
import { covers, siteSwitches, type Settings, type SiteSwitch, type WebRule } from "./state";
import { Switch, type Run } from "./ui";
import type { TabLedger } from "./ledger";

export const plainRule: WebRule = { level: "Default", trackers: true, analysis: true };
export const ruleFor = (s: Settings, host: string) => Object.entries(s.websiteRules).find(([h]) => covers(h, host));
export const switchText: Record<SiteSwitch, [string, string]> = {
  popups: ["Pop-ups", "New tabs and windows that scripts open"],
  outside: ["Scripts from other sites", "The strongest choice that still lets most pages open"],
  frames: ["Frames from other sites", "Embedded videos, maps and comment boxes"],
  media: ["Video and sound", "Media files on this site"],
  fonts: ["Web fonts", "Pages load faster in a system font"],
  scripts: ["All scripts", "Most pages lose their menus, forms and videos"],
};

/** Follow the live count for one tab. */
export function useLedger(tabId?: number) {
  const [entry, set] = useState<TabLedger>();
  useEffect(() => {
    if (tabId == null) return;
    const key = "blocks:" + tabId;
    void chrome.storage.session.get(key).then((d) => set(d[key] as TabLedger | undefined));
    const listen = (c: Record<string, chrome.storage.StorageChange>) => {
      if (c[key]) set(c[key].newValue as TabLedger | undefined);
    };
    chrome.storage.onChanged.addListener(listen);
    return () => chrome.storage.onChanged.removeListener(listen);
  }, [tabId]);
  return entry;
}
export const countOf = (x?: TabLedger) => (x ? x.n.ads + x.n.trackers + x.n.other : 0);

export function Breakdown({ entry, open }: { entry?: TabLedger; open: () => void }) {
  const n = entry?.n || { ads: 0, trackers: 0, other: 0 }, all = countOf(entry);
  return (
    <div className="siteBreakdown">
      <div className="breakdownBar" aria-hidden="true">
        {all > 0 && (["ads", "trackers", "other"] as const).map((k) => n[k] > 0 && <span key={k} className={"bar-" + k} style={{ flexGrow: n[k] }} />)}
      </div>
      <div className="breakdownMeta">
        <span className="key-ads">Ads <b>{n.ads}</b></span>
        <span className="key-trackers">Trackers <b>{n.trackers}</b></span>
        {n.other > 0 && <span className="key-other">Other <b>{n.other}</b></span>}
        <button type="button" className="siteMore" aria-haspopup="dialog" onClick={open}>
          Site controls
          <Icon name="chevronRight" size={13} />
        </button>
      </div>
    </div>
  );
}

export function SiteSheet({ s, site, entry, busy, run, rules, onClose }: {
  s: Settings; site: string; entry?: TabLedger; busy: boolean; run: Run; rules: () => void; onClose: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const rule = ruleFor(s, site)?.[1] || plainRule;
  const at = ruleFor(s, site)?.[0] || site.replace(/^www\./, "");
  const hosts = Object.entries(entry?.hosts || {}).sort((a, b) => b[1][0] - a[1][0]);
  const allowed = (host: string) => s.custom.some((r) => r.allow && covers(r.host, host));
  return (
    <div className="sheetBackdrop" onClick={onClose}>
      <section className="toolSheet siteSheet" role="dialog" aria-modal="true" aria-label="Controls for this site" onClick={(e) => e.stopPropagation()}>
        <div className="sheetHead">
          <div>
            <h2>{at}</h2>
            <small>These choices apply to this site and its subdomains.</small>
          </div>
          <button type="button" className="iconBtn" aria-label="Close site controls" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="sheetSection">
          <span className="sheetLabel">Ad Block on this site</span>
          <div className="segmentedRow" role="group" aria-label="Ad Block on this site">
            {(["Default", "Off", "Low", "Medium", "High"] as const).map((level) => (
              <button key={level} type="button" disabled={busy} aria-pressed={rule.level === level} onClick={() => void run("websiteRule", { ...rule, level }, { host: at })}>
                {level}
              </button>
            ))}
          </div>
        </div>
        <div className="sheetSection">
          <span className="sheetLabel">Also block here</span>
          {siteSwitches.map((name) => (
            <div className="sheetRow" key={name}>
              <span>
                {switchText[name][0]}
                <small>{switchText[name][1]}</small>
              </span>
              <Switch label={"Block " + switchText[name][0].toLowerCase()} on={!!rule.block?.includes(name)} disabled={busy} click={() => void run("siteSwitch", !rule.block?.includes(name), { host: site, name })} />
            </div>
          ))}
        </div>
        <div className="sheetSection">
          <span className="sheetLabel">{hosts.length ? "Blocked on this page · " + hosts.length + (hosts.length === 1 ? " host" : " hosts") : "Blocked on this page"}</span>
          {!hosts.length && <p className="mutedCopy">Nothing yet. Hosts show up here as soon as the page asks for them.</p>}
          <ul className="hostList">
            {hosts.slice(0, showAll ? 150 : 8).map(([host, [n, kind]]) => (
              <li key={host}>
                <i className={"kind " + kind} title={kind === "ads" ? "Ad" : kind === "trackers" ? "Tracker" : "Other"} />
                <span title={host}>{host}</span>
                <b>{n}</b>
                <button type="button" disabled={busy || allowed(host)} aria-label={"Always allow " + host} onClick={() => void run("custom", true, { host, allow: true })}>
                  {allowed(host) ? "Allowed" : "Allow"}
                </button>
              </li>
            ))}
          </ul>
          {hosts.length > 8 && !showAll && (
            <button type="button" className="btnSecondary" onClick={() => setShowAll(true)}>Show all {hosts.length}</button>
          )}
        </div>
        <div className="sheetFooter">
          <button type="button" className="btnSecondary" onClick={rules}>Open Site Rules</button>
          <button type="button" className="btnPrimary" onClick={onClose}>Done</button>
        </div>
      </section>
    </div>
  );
}
