// The simple popup: one big button, four switches and the VPN.
import React from "react";
import { Icon, type IconName } from "./icons";
import { useLiquid } from "./liquid";
import { useVpnState } from "./view";

export type Tile = { name: string; label: string; icon: IconName; on: boolean; disabled: boolean; toggle: () => void };

export function PowerOrb({ on, busy, click }: { on: boolean; busy: boolean; click: () => void }) {
  const lens = useLiquid<HTMLButtonElement>(34, 62);
  return (
    <div className={"orbWrap" + (on ? " on" : "")}>
      <button ref={lens} type="button" className="orb round" disabled={busy} aria-label={on ? "Turn protection off" : "Turn protection on"} aria-pressed={on} onClick={click}>
        <svg aria-hidden="true" viewBox="0 0 48 48"><path d="M24 7v16M14.5 13.5a15.5 15.5 0 1 0 19 0" /></svg>
      </button>
    </div>
  );
}

export function SimplePanel({ on, status, detail, busy, power, site, tiles, vpn, openVpn, signedIn }: {
  on: boolean; status: string; detail: React.ReactNode; busy: boolean; power: () => void;
  site?: { label: string; disabled: boolean; click: () => void };
  tiles: Tile[]; vpn: boolean; signedIn: boolean; openVpn: () => void;
}) {
  const link = useVpnState(vpn && signedIn);
  const live = link.active && link.state === "Connected";
  return (
    <div className="simplePanel">
      <section className="simpleHero" aria-label="Current site">
        <PowerOrb on={on} busy={busy} click={power} />
        <h1 aria-live="polite">{status}</h1>
        <p>{detail}</p>
        {site && <button type="button" className="sitePauseBtn" disabled={site.disabled} onClick={site.click}>{site.label}</button>}
      </section>
      <div className="tileGridSimple" role="group" aria-label="Protections">
        {tiles.map((t) => (
          <button key={t.name} type="button" role="switch" className="controlTile" aria-label={t.name} aria-checked={t.on} disabled={t.disabled} onClick={t.toggle}>
            <Icon name={t.icon} size={19} />
            <span><strong>{t.label}</strong><small>{t.on ? "Blocked" : "Allowed"}</small></span>
          </button>
        ))}
      </div>
      {vpn && (
        <button type="button" className={"vpnRow" + (live ? " live" : "")} onClick={openVpn} aria-label="VPN">
          <Icon name="vpn" size={19} />
          <span><strong>VPN</strong><small>{!signedIn ? "Sign in to use it" : live ? "Connected" + (link.city ? " to " + link.city : "") : link.state === "Disconnected" ? "Off" : link.state}</small></span>
          <Icon name="chevronRight" size={16} />
        </button>
      )}
    </div>
  );
}
