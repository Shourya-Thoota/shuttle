import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Icon } from "./icons";
import { listedParams, parseBlockedParams } from "./blockedUtils";
import "./style.css";
import "./glass.css";

function BlockedPage() {
  const { targetUrl, host, score, riskLabel, category, reasons, listed } =
    parseBlockedParams(location.search);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void chrome.storage.local.get("state").then((d) => {
      const s = d.state as
        | { theme?: string; reduced?: boolean; accent?: string }
        | undefined;
      if (s?.theme) document.documentElement.dataset.theme = s.theme;
      if (s?.reduced) document.documentElement.dataset.reduced = "true";
      if (s?.accent)
        document.documentElement.style.setProperty("--chosen", s.accent);
    });
  }, []);

  const goBack = () => {
    // The worker navigates the tab to this warning after the blocked document.
    // A single history.back() would reload that document and trigger the same warning.
    // A listed page never loaded, so there one step is enough.
    if (history.length >= (listed ? 2 : 3)) {
      history.go(listed ? -1 : -2);
      setTimeout(() => location.replace("about:blank"), 1200);
    } else location.replace("about:blank");
  };

  const bypass = async (permanent: boolean) => {
    if (!targetUrl) return;
    setBusy(true);
    setError("");
    try {
      const res = await chrome.runtime.sendMessage({
        kind: "bypass-harmful",
        host,
        permanent,
      });
      if (res?.error) throw new Error(res.error);
      if (res?.ok !== true) throw Error("Could not confirm the exception.");
      // Navigation is performed by the worker only after the exception is committed.
    } catch (e) {
      setError((e as Error).message || "Could not open this page.");
      setBusy(false);
    }
  };

  const manage = () => {
    void chrome.tabs.create({
      url: chrome.runtime.getURL(
        "dashboard.html#" + encodeURIComponent("Harmful Sites"),
      ),
    });
  };

  return (
    <main className="blockedShell">
      <div className="blockedCard">
        <div className="blockedBrand">
          <img src="/icon48.png" width="28" height="28" alt="" />
          <span>Shuttle · Harmful Site Blocker</span>
        </div>

        <div className="blockedHero">
          <div className="blockedShield" aria-hidden="true">
            <Icon name="shieldAlert" size={28} />
          </div>
          <div>
            <span className="blockedRiskBadge">
              {riskLabel} · {category}
            </span>
            <h1>Shuttle blocked a potentially harmful site</h1>
          </div>
        </div>

        <div className="blockedHostBox">
          <div>
            <small>Blocked destination</small>
            <strong>{host}</strong>
          </div>
          <div
            className="blockedScore"
            aria-label={`Threat score ${score} out of 100`}
          >
            <small>Threat score</small>
            <strong>{score}</strong>
          </div>
        </div>

        <div className="blockedReasons">
          <h2>Why this page was blocked</h2>
          <ul>
            {reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>

        {error && (
          <p className="inlineAlert" role="alert">
            {error}
          </p>
        )}

        <div className="blockedActions">
          <button type="button" className="btnPrimary" onClick={goBack}>
            Go Back Safely
          </button>
          <button
            type="button"
            className="btnSecondary"
            disabled={busy || !targetUrl}
            onClick={() => void bypass(false)}
          >
            Visit Anyway
          </button>
          <button
            type="button"
            className="btnGhost"
            disabled={busy || !targetUrl}
            onClick={() => void bypass(true)}
          >
            Unblock Permanently
          </button>
          <button type="button" className="btnGhost" onClick={manage}>
            Manage Harmful Sites ↗
          </button>
        </div>
      </div>
    </main>
  );
}

/** Chrome opened this page in place of a listed one. Ask the worker which one it was. */
async function start() {
  if (location.search === "?listed") {
    const { url } = (await chrome.runtime.sendMessage({ kind: "listed-page" }).catch(() => null)) || {};
    // The worker compares this address with the one that Chrome reports, so load it again.
    return location.replace("blocked.html?" + listedParams(url || ""));
  }
  createRoot(document.getElementById("root")!).render(<BlockedPage />);
}
void start();
