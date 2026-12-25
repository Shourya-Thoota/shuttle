import {Notice} from "./Notice";
import { useEffect, useRef, useState } from "react";
import { defaults, fonts, type Appearance } from "./appearance";
import { Icon } from "./icons";

const THEMES: readonly Appearance["theme"][] = ["Auto", "Light", "Dark"];
const FONT_NAMES = Object.keys(fonts) as Array<keyof typeof fonts>;

export function AppearanceMenu({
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
  const [prefs, setPrefs] = useState<Appearance>(defaults);
  const [reader, setReader] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const initialRef = useRef<{ prefs: Appearance; reader: boolean }>({
    prefs: defaults,
    reader: false,
  });

  useEffect(() => {
    if (!open) return;
    setErr("");
    if (!supported || tabId == null) {
      setPrefs(defaults);
      setReader(false);
      return;
    }
    let cancelled = false;
    setBusy(true);
    void chrome.tabs
      .sendMessage(tabId, { kind: "page-appearance" }, { frameId: 0 })
      .then((res) => {
        if (cancelled) return;
        if (!res?.prefs || typeof res.reader !== "boolean") throw Error("Missing page response");
        {
          const nextPrefs: Appearance = {
            theme: THEMES.includes(res.prefs.theme) ? res.prefs.theme : defaults.theme,
            font: res.prefs.font in fonts ? res.prefs.font : defaults.font,
            size: typeof res.prefs.size === "number" ? res.prefs.size : defaults.size,
          };
          const nextReader = Boolean(res.reader);
          setPrefs(nextPrefs);
          setReader(nextReader);
          initialRef.current = { prefs: nextPrefs, reader: nextReader };
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErr("Reload this website to adjust webpage appearance.");
        }
      }).finally(() => { if (!cancelled) setBusy(false); });
    return () => {
      cancelled = true;
    };
  }, [open, supported, tabId]);

  if (!open) return null;

  const push = async (
    nextPrefs: Appearance,
    nextReader?: boolean,
    commit = false,
  ): Promise<boolean> => {
    if (!supported || tabId == null) {
      setErr("Webpage Appearance works on standard websites (http:// or https://).");
      return false;
    }
    setBusy(true);
    setErr("");
    try {
      const res = await chrome.tabs.sendMessage(
        tabId,
        {
          kind: "page-appearance",
          prefs: nextPrefs,
          preview: !commit,
          ...(nextReader === undefined ? {} : { reader: nextReader }),
        },
        { frameId: 0 },
      );
      if (res?.error) {
        setErr(res.error);
        return false;
      }
      if (!res?.prefs || typeof res.reader !== "boolean" ||
        res.prefs.theme !== nextPrefs.theme || res.prefs.font !== nextPrefs.font ||
        res.prefs.size !== nextPrefs.size || (nextReader !== undefined && nextReader !== res.reader))
        throw Error("Page did not confirm changes");
      setPrefs(res.prefs);
      setReader(res.reader);
      return true;
    } catch {
      setErr("Reload this website to adjust webpage appearance.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const applyAndClose = async () => {
    const ok = await push(prefs, undefined, true);
    if (ok) {
      initialRef.current = { prefs, reader };
      onClose();
    }
  };

  const cancelAndClose = async () => {
    if (supported && tabId != null) {
      const initial = initialRef.current;
      const changed =
        initial.prefs.theme !== prefs.theme ||
        initial.prefs.font !== prefs.font ||
        initial.prefs.size !== prefs.size ||
        initial.reader !== reader;
      if (changed) {
        if (!await push(initial.prefs, initial.reader)) return;
      }
    }
    onClose();
  };

  return (
    <div className="sheetBackdrop" onClick={busy ? undefined : cancelAndClose}>
      <section
        className="toolSheet"
        role="dialog"
        aria-modal="true"
        aria-label="Appearance"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheetHead">
          <div>
            <h2>Appearance</h2>
            <small>Adjust how this webpage looks, or open Reader Mode.</small>
          </div>
          <button
            type="button"
            className="iconBtn"
            aria-label="Close Appearance"
            onClick={busy ? undefined : cancelAndClose}
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        {!supported ? (
          <p className="unsupportedNote">
            Webpage Appearance works on standard websites (http:// or https://). To
            change Shuttle’s own interface theme, use Settings.
          </p>
        ) : (
          <>
            <div className="sheetSection">
              <button
                type="button"
                className={"readerToggleBtn" + (reader ? " active" : "")}
                aria-pressed={reader}
                disabled={busy}
                onClick={() => void push(prefs, !reader)}
              >
                <span>
                  <strong>Reader Mode</strong>
                  <small>Clean, distraction-free article view</small>
                </span>
                <span className="pillBadge">{reader ? "ON" : "OFF"}</span>
              </button>
            </div>

            <div className="sheetSection">
              <span className="sheetLabel">Page theme</span>
              <div className="segmentedRow" role="group" aria-label="Page theme">
                {THEMES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={prefs.theme === t}
                    disabled={busy}
                    onClick={() => void push({ ...prefs, theme: t })}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="sheetRow">
              <div role="group" aria-label="Font" className="choiceTiles">{FONT_NAMES.map(f=><button type="button" key={f} disabled={busy} aria-pressed={prefs.font===f} onClick={()=>void push({...prefs,font:f})}>{f}</button>)}</div>
            </div>

            <div className="sheetRow">
              <span>Text size ({prefs.size}%)</span>
              <div className="stepperRow">
                <button
                  type="button"
                  aria-label="Decrease text size"
                  disabled={busy || prefs.size <= 80}
                  onClick={() =>
                    void push({
                      ...prefs,
                      size: Math.max(80, prefs.size - 10),
                    })
                  }
                >
                  A−
                </button>
                <button
                  type="button"
                  aria-label="Increase text size"
                  disabled={busy || prefs.size >= 160}
                  onClick={() =>
                    void push({
                      ...prefs,
                      size: Math.min(160, prefs.size + 10),
                    })
                  }
                >
                  A+
                </button>
              </div>
            </div>
          </>
        )}

        {err && (
          <Notice warning title="Check settings" message={err}/>
        )}

        <div className="sheetFooter">
          {supported && (
            <button
              type="button"
              className="btnSecondary"
              disabled={busy}
              onClick={() => void push(defaults, false, true).then(ok => { if (ok) initialRef.current = {prefs: defaults, reader: false}; })}
            >
              Reset appearance
            </button>
          )}
          <button
            type="button"
            className="btnGhost"
            disabled={busy}
            onClick={() => void cancelAndClose()}
          >
            Cancel
          </button>
          {supported && (
            <button
              type="button"
              className="btnPrimary"
              disabled={busy}
              onClick={() => void applyAndClose()}
            >
              Apply
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
