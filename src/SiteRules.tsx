// Everything that Shuttle does differently on one website, on one page.
import React, { useEffect, useState } from "react";
import { Notice } from "./Notice";
import { Icon } from "./icons";
import { plainRule, ruleFor, switchText } from "./SitePanel";
import { covers, hostFromEntry, siteSwitches, type Settings, type WebRule } from "./state";
import { presetFor, sites } from "./presets";
import logos from "./siteIcons.json";
import type { SyncState } from "./sync";
import { Setting, Switch, type Run } from "./ui";
import { vpnApiRequest } from "./vpnClient";

const fromHash = () => {
  try {
    return decodeURIComponent(location.hash.split("~")[1] || "");
  } catch {
    return "";
  }
};
const minutesLeft = (until: number) => Math.max(1, Math.ceil((until - Date.now()) / 60000));
const hiddenOn = (s: Settings, host: string) =>
  s.myFilters.split("\n").map((x) => x.trim()).filter((x) => {
    const name = /^([^#\s!]+)##/.exec(x)?.[1];
    return !!name && name.split(",").some((h) => h === host);
  });

function summary(s: Settings, host: string) {
  const r = s.websiteRules[host], out: string[] = [];
  if (s.trusted.includes(host)) out.push("Protection off");
  if (s.relaxed[host] > Date.now()) out.push("Ads allowed for " + minutesLeft(s.relaxed[host]) + " min");
  if (r && r.level !== "Default") out.push(r.level === "Off" ? "Ads allowed" : r.level + " ad blocking");
  if (r && !r.trackers) out.push("Trackers allowed");
  if (r?.block?.length) out.push("Also blocks " + r.block.map((x) => switchText[x][0].toLowerCase()).join(", "));
  if (r && (!r.analysis || r.clean === false || r.identity === false)) out.push("Some protections off");
  const hidden = hiddenOn(s, host).length;
  if (hidden) out.push(hidden + (hidden === 1 ? " item hidden" : " items hidden"));
  if (s.unblockedSites.includes(host)) out.push("Warnings off");
  return out;
}

export function SiteRules({ s, busy, run, sync }: { s: Settings; busy: boolean; run: Run; sync: SyncState }) {
  const [query, setQuery] = useState("");
  const [host, setHost] = useState(fromHash);
  const [message, say] = useState("");
  useEffect(() => {
    const jump = () => setHost(fromHash());
    window.addEventListener("hashchange", jump);
    return () => window.removeEventListener("hashchange", jump);
  }, []);
  const filtered = s.myFilters.split("\n").flatMap((x) => /^\s*([a-z0-9.-]+\.[a-z0-9-]+)##/.exec(x)?.[1] || []);
  const all = [...new Set([...s.trusted, ...Object.keys(s.websiteRules), ...Object.keys(s.relaxed).filter((h) => s.relaxed[h] > Date.now()), ...s.unblockedSites, ...filtered])].sort();
  const q = query.trim().toLowerCase(), found = all.filter((x) => !q || x.includes(q));
  const choose = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setHost(hostFromEntry(query).replace(/^www\./, ""));
      setQuery("");
    } catch (error) {
      say((error as Error).message);
    }
  };
  return (
    <div className="siteDesk">
      <section className="settingsCard sitePicker" aria-label="Sites with rules">
        <form className="addList" onSubmit={choose}>
          <input type="search" aria-label="Find or add a site" placeholder="Find or add a site" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="submit" className="btnPrimary" disabled={!query.trim()}>Open</button>
        </form>
        <ul className="siteList">
          {found.map((x) => (
            <li key={x}>
              <button type="button" aria-current={x === host || undefined} onClick={() => setHost(x)}>
                <b>{x}</b>
                <small>{summary(s, x).join(" · ") || "Default settings"}</small>
              </button>
            </li>
          ))}
        </ul>
        {!found.length && <p className="mutedCopy">{q ? "No rule for this site yet. Press Open to make one." : "No site rules yet. Every site uses your normal protection."}</p>}
      </section>
      {host ? <SiteEditor key={host} {...{ s, busy, run, sync, host, say }} /> : (
        <section className="settingsCard emptyDesk">
          <Icon name="trustedSites" size={30} />
          <h2>Pick a site</h2>
          <p className="mutedCopy">Allow ads on a site you like, fix a page that broke, or block more on a noisy one. You can also open this page from the Shuttle panel on any website.</p>
        </section>
      )}
      <Notice message={message} onDismiss={() => say("")} />
    </div>
  );
}

function SiteEditor({ s, busy, run, sync, host, say }: { s: Settings; busy: boolean; run: Run; sync: SyncState; host: string; say: (x: string) => void }) {
  const [at, rule] = ruleFor(s, host) || [host, plainRule];
  const [problem, setProblem] = useState("load");
  const trusted = s.trusted.find((h) => covers(h, host));
  const open = s.unblockedSites.includes(host), relaxed = s.relaxed[host] > Date.now();
  const hidden = hiddenOn(s, host);
  const set = (value: Partial<WebRule>) => void run("websiteRule", { ...rule, ...value }, { host: at });
  const off = busy || !!trusted, trackersOn = s.categories.includes("trackers");
  const report = async () => {
    try {
      const preset = presetFor(host)?.[0];
      await vpnApiRequest("issue", {
        serverUrl: sync.serverUrl, sessionId: sync.sessionId,
        body: { host, category: problem, consent: true, note: JSON.stringify({
          version: chrome.runtime.getManifest().version, level: rule.level === "Default" ? s.adLevel : rule.level,
          preset: preset && !s.disabledPresets.includes(preset) ? preset : null, analysis: rule.analysis && s.analysis,
          trackers: rule.trackers && s.categories.includes("trackers"), ads: s.categories.includes("ads"),
        }) },
      });
      say("Report sent. Try allowing ads for ten minutes and reload the page.");
    } catch (error) {
      say((error as Error).message);
    }
  };
  return (
    <div className="dashStack">
      <section className="settingsCard">
        <h2>{host}</h2>
        {at !== host && <p className="mutedCopy">This site uses the rule for {at}.</p>}
        <Setting name="Protection" about={trusted && trusted !== host ? "Off, because " + trusted + " is off" : "Turn every filter off on this site and its subdomains"}>
          <Switch label="Protection on this site" on={!trusted} disabled={busy} click={() => void run("trusted", !trusted, { host: trusted || host })} />
        </Setting>
        <Setting name="Ad Block" about="Default follows your main setting">
          <div className="segmentedRow" role="group" aria-label="Ad Block level for this site">
            {(["Default", "Off", "Low", "Medium", "High"] as const).map((level) => (
              <button key={level} type="button" disabled={off} aria-pressed={rule.level === level} onClick={() => set({ level })}>{level}</button>
            ))}
          </div>
        </Setting>
        <Setting name="Allow ads for 10 minutes" about="Useful to check if a filter broke the page">
          <button type="button" className="btnSecondary" disabled={off} onClick={() => void run("relax", !relaxed, { host })}>{relaxed ? "Block ads again" : "Allow for now"}</button>
        </Setting>
        {([["trackers", "Tracker Block", "Analytics and tracking scripts", trackersOn], ["analysis", "Intelligent Analysis", "Finds ads that no list knows", s.analysis], ["clean", "Link Cleaner", "Removes tracking codes from links", s.linkCleaner], ["identity", "Identity Protection", "Hides cookies and referrers from other sites", s.identity]] as const).map(([key, name, about, on]) => (
          <Setting key={key} name={name} about={on ? about : "Off for every site. You can turn it on in Protection."}>
            <Switch label={name + " on this site"} on={on && rule[key] !== false} disabled={off || !on} click={() => set({ [key]: rule[key] === false })} />
          </Setting>
        ))}
      </section>
      <section className="settingsCard">
        <h2>Also block on this site</h2>
        {siteSwitches.map((name) => (
          <Setting key={name} name={switchText[name][0]} about={switchText[name][1]}>
            <Switch label={"Block " + switchText[name][0].toLowerCase() + " on this site"} on={!!rule.block?.includes(name)} disabled={off} click={() => void run("siteSwitch", !rule.block?.includes(name), { host, name })} />
          </Setting>
        ))}
      </section>
      {hidden.length > 0 && (
        <section className="settingsCard">
          <h2>Hidden by you</h2>
          {hidden.map((line) => (
            <Setting key={line} name={<code>{line.slice(line.indexOf("##") + 2)}</code>}>
              <button type="button" className="btnSecondary" disabled={busy} onClick={() => void run("removeFilter", line)}>Show again</button>
            </Setting>
          ))}
        </section>
      )}
      <section className="settingsCard">
        <h2>Something wrong?</h2>
        <Setting name="Harmful-site warnings" about="Shuttle warns you when a page looks like a scam">
          <Switch label="Harmful-site warnings on this site" on={!open} disabled={busy} click={() => void run("unblockedSite", !open, { host })} />
        </Setting>
        <Setting name="Report this website" about="Sends the site name, the problem and your protection settings with your account. No page text or full addresses.">
          {sync.sessionId ? (
            <>
              <select aria-label="What went wrong" value={problem} onChange={(e) => setProblem(e.target.value)}>
                {Object.entries({ load: "Page does not load", video: "Video does not play", "sign-in": "Sign-in fails", checkout: "Checkout fails", layout: "Content is missing", warning: "Ad blocker warning", other: "Other" }).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
              </select>
              <button type="button" className="btnSecondary" onClick={report}>Send report</button>
            </>
          ) : <a href={"mailto:support@vibhavgpt.com?subject=" + encodeURIComponent("Shuttle on " + host)}>Email support</a>}
        </Setting>
        {(s.websiteRules[host] || s.trusted.includes(host) || relaxed) && (
          <Setting name="Back to normal" about="Removes every rule for this site. What you hid stays hidden.">
            <button type="button" className="btnDanger" disabled={busy} onClick={async () => {
              if (s.trusted.includes(host)) await run("trusted", false, { host });
              if (relaxed) await run("relax", false, { host });
              if (s.websiteRules[host]) await run("websiteRule", null, { host });
              say("Rules removed.");
            }}>Remove rules</button>
          </Setting>
        )}
      </section>
    </div>
  );
}

/** The seven sites that have their own small helpers. */
export function SiteHelpers({ s, busy, run }: { s: Settings; busy: boolean; run: Run }) {
  return (
    <details className="moreLists">
      <summary>Helpers for big websites</summary>
      {sites.map(([id, , name, about]) => (
        <div className="row" key={id}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill={id === "x" ? "currentColor" : "#" + logos[id].hex} d={logos[id].path} /></svg>
          <span><b>{name}</b><small>{about}</small></span>
          <Switch label={name} on={!s.disabledPresets.includes(id)} disabled={busy} click={() => void run("preset", s.disabledPresets.includes(id), { name: id })} />
        </div>
      ))}
    </details>
  );
}
