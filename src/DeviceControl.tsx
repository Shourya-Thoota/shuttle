import {Notice} from "./Notice";
import { useEffect, useState } from "react";
import {
  browsers,
  systems,
  type BrowserName,
  type Kind,
  type OS,
  type Profile,
} from "./device";
import logos from "./deviceLogos.json";
import { Icon } from "./icons";

const DEVICE_KINDS: readonly Kind[] = ["Computer", "Mobile"];

// Only Android and Linux show their own marks. Other systems get a plain outline.
function OsLogo({ os }: { os: OS }) {
  if (os === "Windows") return <Icon name="desktop" size={16} />;
  if (os === "macOS" || os === "Chrome OS") return <KindLogo kind="Computer" />;
  if (os === "iOS") return <KindLogo kind="Mobile" />;
  return (
    <svg className="osSvgLogo" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d={logos[os === "Android" ? "android" : "linux"]} />
    </svg>
  );
}

function KindLogo({ kind }: { kind: Kind }) {
  if (kind === "Computer") {
    return <Icon name="laptop" size={16} />;
  }
  return (
    <svg
      className="shuttleIcon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <path d="M11 18h2" />
    </svg>
  );
}

export function DeviceControl({
  tabId,
  supported,
  open,
  onClose,
}: {
  tabId?: number;
  supported: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Kind>("Computer");
  const [os, setOs] = useState<OS>("macOS");
  const [browser, setBrowser] = useState<BrowserName>("Safari");
  const [active, setActive] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
    setErr("");
    if (!supported || tabId == null) {
      setActive(null);
      return;
    }
    let cancelled = false;
    setBusy(true);
    void chrome.runtime
      .sendMessage({ kind: "device-control", action: "status", tabId })
      .then((res) => {
        if (cancelled) return;
        if (!res || res.error || !("profile" in res)) throw Error("Missing profile");
        if (res.profile) {
          const p = res.profile as Profile;
          setActive(p);
          setKind(p.kind);
          setOs(p.os);
          setBrowser(p.browser || "Chrome");
        } else {
          setActive(null);
          setKind("Computer");
          setOs("macOS");
          setBrowser("Safari");
        }
      })
      .catch(() => {
        if (!cancelled) setErr("Could not check the active tab’s Device Control status.");
      }).finally(() => { if (!cancelled) setBusy(false); });
    return () => {
      cancelled = true;
    };
  }, [open, supported, tabId]);

  if (!open) return null;

  const availableOs = systems[kind] as readonly OS[];
  const availableBrowsers = browsers(os);

  const selectKind = (nextKind: Kind) => {
    setErr("");
    setKind(nextKind);
    const nextOsList = systems[nextKind] as readonly OS[];
    if (!nextOsList.includes(os)) {
      const nextOs = nextOsList[0];
      setOs(nextOs);
      const nextBrowsers = browsers(nextOs);
      if (!nextBrowsers.includes(browser)) setBrowser(nextBrowsers[0]);
    }
  };

  const selectOs = (nextOs: OS) => {
    setErr("");
    setOs(nextOs);
    const nextBrowsers = browsers(nextOs);
    if (!nextBrowsers.includes(browser)) setBrowser(nextBrowsers[0]);
  };

  const buildProfile = (): Profile => ({
    kind,
    os,
    browser,
    width: kind === "Mobile" ? 390 : 1440,
    height: kind === "Mobile" ? 844 : 900,
    customSize: false,
  });

  const apply = async () => {
    if (!supported || tabId == null) {
      setErr("Open a standard website (http:// or https://) to use Device Control.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const profile = buildProfile();
      const res = await chrome.runtime.sendMessage({
        kind: "device-control",
        action: "apply",
        tabId,
        profile,
      });
      if (res?.error) throw new Error(res.error);
      if (res?.profile?.os !== os || res.profile.kind !== kind || res.profile.browser !== browser)
        throw Error("Profile not confirmed. Reopen Shuttle and try again.");
      setActive(res.profile);
      onClose();
    } catch (e) {
      setErr((e as Error).message || "Could not apply profile.");
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!supported || tabId == null) {
      onClose();
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const res = await chrome.runtime.sendMessage({
        kind: "device-control",
        action: "reset",
        tabId,
      });
      if (res?.error) throw new Error(res.error);
      if (res?.profile !== null) throw Error("Reset not confirmed. Reopen Shuttle and try again.");
      setActive(null);
      onClose();
    } catch (e) {
      setErr((e as Error).message || "Could not restore default profile.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheetBackdrop" onClick={busy ? undefined : onClose}>
      <section
        className="toolSheet"
        role="dialog"
        aria-modal="true"
        aria-label="Device Control"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheetHead">
          <div>
            <h2>Device Control</h2>
            <small>
              {active
                ? `Active in this tab: ${active.kind} · ${active.os} · ${active.browser || "Chrome"}`
                : "Choose the device type, OS, and browser this tab reports."}
            </small>
          </div>
          <button
            type="button"
            className="iconBtn"
            aria-label="Close Device Control"
            onClick={busy ? undefined : onClose}
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        {!supported ? (
          <p className="unsupportedNote">
            Device Control works on standard websites (http:// or https://). Open a
            webpage tab and reopen Shuttle to change its reported browser identity.
          </p>
        ) : (
          <>
            <div className="sheetSection">
              <span className="sheetLabel">Step 1 · Device type</span>
              <div className="deviceStepGrid" role="group" aria-label="Device type">
                {DEVICE_KINDS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="deviceTile"
                    aria-pressed={kind === item}
                    disabled={busy}
                    onClick={() => selectKind(item)}
                  >
                    <KindLogo kind={item} />
                    <span>{item}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="sheetSection">
              <span className="sheetLabel">Step 2 · Operating system</span>
              <div className="tileGrid" role="group" aria-label="Operating system">
                {availableOs.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="deviceTile"
                    aria-pressed={os === item}
                    disabled={busy}
                    onClick={() => selectOs(item)}
                  >
                    <OsLogo os={item} />
                    <span>{item}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="sheetSection">
              <span className="sheetLabel">Step 3 · Browser</span>
              <div className="tileGrid" role="group" aria-label="Browser">
                {availableBrowsers.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="deviceTile"
                    aria-pressed={browser === item}
                    disabled={busy}
                    onClick={() => {
                      setErr("");
                      setBrowser(item);
                    }}
                  >
                    <Icon name="browserWindow" size={16} />
                    <span>{item}</span>
                  </button>
                ))}
              </div>
            </div>

            <p className="deviceNote">
              Changes only the reported OS and browser identity for this tab. Does not
              change the rendering engine, physical device, viewport, or IP address.
            </p>
          </>
        )}

        {err && (
          <Notice warning title="Check settings" message={err}/>
        )}

        <div className="sheetFooter">
          {supported && active && (
            <button
              type="button"
              className="btnSecondary"
              disabled={busy}
              onClick={reset}
            >
              Return to default
            </button>
          )}
          <button
            type="button"
            className="btnGhost"
            disabled={busy}
            onClick={busy ? undefined : onClose}
          >
            Cancel
          </button>
          {supported && (
            <button
              type="button"
              className="btnPrimary"
              disabled={busy}
              onClick={apply}
            >
              {busy ? "Applying…" : "Apply & reload"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
