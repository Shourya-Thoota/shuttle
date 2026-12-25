// The questions on the first run. Every answer applies at once and can change later.
import React, { useEffect, useState } from "react";
import { AccentChoice, LayoutChoice, ThemeChoice } from "./choices";
import { Icon, type IconName } from "./icons";
import type { Settings } from "./state";
import { SYNC_ENABLED } from "./sync";
import { browserName, firefox } from "./target";
import type { Run } from "./ui";
import type { View } from "./view";

const steps = (["look", "layout", "strength", "vpn", "account", "done"] as const).filter((x) => SYNC_ENABLED || (x !== "vpn" && x !== "account"));
type Step = (typeof steps)[number];
const heading: Record<Step, [string, string]> = {
  look: ["Welcome to Shuttle", "Protection is already on. Pick a look, or skip this and start browsing."],
  layout: ["How much do you want to see?", "Both layouts block the same things. Switch whenever you like."],
  strength: ["How much should Shuttle remove?", "Stronger choices clear more of the page. A site that breaks can be paused with one click."],
  vpn: ["Do you want the VPN?", "It hides your address from websites. Ad blocking never needs it."],
  account: ["Sign in with VibhavGPT", "Only the VPN and settings sync use an account."],
  done: ["You’re ready", "Three things worth knowing."],
};

function Option({ on, icon, name, about, busy, pick }: { on: boolean; icon: IconName; name: string; about: string; busy?: boolean; pick: () => void }) {
  return (
    <button type="button" className="optionRow" aria-pressed={on} disabled={busy} onClick={pick}>
      <span className="featureIconBox on"><Icon name={icon} size={18} /></span>
      <span>
        <strong>{name}</strong>
        <small>{about}</small>
      </span>
      <span className="optionMark" aria-hidden="true">{on && <Icon name="check" size={14} />}</span>
    </button>
  );
}

export function Setup({ s, busy, run, view, setView, vpn, setVpn, signedIn, brand, finish, moved, children }: {
  s: Settings; busy: boolean; run: Run; view: View; setView: (v: View) => void;
  vpn: boolean; setVpn: (on: boolean) => void; signedIn: boolean;
  brand: React.ReactNode; finish: () => void; moved: () => void; children: React.ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const step = steps[index], last = step === "done";
  const cookies = s.lists.includes("cookies");
  const strong = s.adLevel === "High" && cookies;
  const go = (n: number) => { moved(); setIndex(n); };
  useEffect(() => {
    document.getElementById("stepTitle")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [index]);
  const strength = async (high: boolean) => {
    if (!(await run("adLevel", high ? "High" : "Medium"))) return;
    if (cookies !== high) await run("list", high, { name: "cookies" });
  };
  return (
    <main className="setup">
      <header className="setupBar">
        {brand}
        {!last && <button type="button" className="btnGhost" onClick={finish}>Skip setup</button>}
      </header>
      <section className="setupCard" aria-labelledby="stepTitle">
        <div className="setupDots" role="img" aria-label={"Step " + (index + 1) + " of " + steps.length}>
          {steps.map((x, i) => <i key={x} data-on={i === index} data-past={i < index} />)}
        </div>
        <h1 id="stepTitle" tabIndex={-1}>{heading[step][0]}</h1>
        <p className="setupLead">{heading[step][1]}</p>
        <div className="setupBody" key={step}>
          {step === "look" && (
            <>
              <ThemeChoice value={s.theme} busy={busy} pick={(t) => void run("theme", t)} />
              <div className="setupAccent"><span>Color</span><AccentChoice value={s.accent} busy={busy} pick={(v) => void run("accent", v)} /></div>
            </>
          )}
          {step === "layout" && <LayoutChoice value={view} pick={setView} />}
          {step === "strength" && (
            <>
              <Option on={!strong} busy={busy} icon="shieldCheck" name="Recommended" about="Ads, pop-ups, trackers and scam pages" pick={() => void strength(false)} />
              <Option on={strong} busy={busy} icon="adBlock" name="Everything" about="Also cookie notices, sign-up boxes and ad-blocker warnings" pick={() => void strength(true)} />
            </>
          )}
          {step === "vpn" && (
            <>
              <Option on={vpn} icon="vpn" name="Yes, keep the VPN in the panel" about="Free accounts get a monthly allowance. You connect when you want to." pick={() => setVpn(true)} />
              <Option on={!vpn} icon="shieldCheck" name="No, only block ads and trackers" about="The panel stays smaller. The VPN page brings it back." pick={() => setVpn(false)} />
            </>
          )}
          {step === "account" && children}
          {last && (
            <ol className="setupTips">
              <li><Icon name="pin" size={18} /><span><strong>Pin Shuttle</strong>{firefox ? "Right-click Shuttle in the Extensions menu and choose Pin to Toolbar." : "Open " + browserName + "’s Extensions menu, the puzzle piece, and pin Shuttle. Its number counts what was blocked on the page."}</span></li>
              <li><Icon name="pause" size={18} /><span><strong>If a site looks broken</strong>Open Shuttle there, choose Pause on this site and reload.</span></li>
              <li><Icon name="hideElement" size={18} /><span><strong>Hide anything else</strong>Choose Hide Element and click what you never want to see again.</span></li>
            </ol>
          )}
        </div>
        <footer className="setupNav">
          {index > 0 ? <button type="button" className="btnSecondary" onClick={() => go(index - 1)}>Back</button> : <span />}
          <button type="button" className={step === "account" && !signedIn ? "btnSecondary" : "btnPrimary"} onClick={last ? finish : () => go(index + 1)}>
            {last ? "Open Shuttle" : step === "account" && !signedIn ? "Not now" : "Continue"}
          </button>
        </footer>
      </section>
    </main>
  );
}
