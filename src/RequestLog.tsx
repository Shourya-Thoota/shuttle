// A live view of the requests that pages make. It listens only while it is on
// screen, keeps the rows in memory and saves nothing.
import { isStandIn, ownPage, refused } from "./target";
import { useEffect, useMemo, useRef, useState } from "react";
import { covers, type Settings } from "./state";
import type { Run } from "./ui";

type Row = { id: number; at: number; what: "blocked" | "replaced" | "loaded" | "failed"; type: string; url: string; host: string; page: string };
const limit = 500;
const names: Record<string, string> = { main_frame: "page", sub_frame: "frame", xmlhttprequest: "fetch", stylesheet: "style", csp_report: "report" };
const hostOf = (url = "") => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};

export function RequestLog({ s, busy, run }: { s: Settings; busy: boolean; run: Run }) {
  const [on, setOn] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [show, setShow] = useState("blocked");
  const [query, setQuery] = useState("");
  const next = useRef(0), wait = useRef<Row[]>([]);
  useEffect(() => {
    if (!on) return;
    const web = chrome.webRequest;
    const add = (what: Row["what"], d: { url: string; type: string; initiator?: string; timeStamp: number }) => {
      if (ownPage.test(d.initiator || "")) return;
      wait.current.push({ id: next.current++, at: d.timeStamp, what, type: d.type, url: d.url, host: hostOf(d.url), page: hostOf(d.initiator) || hostOf(d.url) });
    };
    const done = (d: chrome.webRequest.OnCompletedDetails) => add("loaded", d);
    const fail = (d: chrome.webRequest.OnErrorOccurredDetails) => add(refused(d.error) ? "blocked" : "failed", d);
    const moved = (d: chrome.webRequest.OnBeforeRedirectDetails) => {
      if (isStandIn(d.redirectUrl)) add("replaced", d);
    };
    const filter = { urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] };
    web.onCompleted.addListener(done, filter);
    web.onErrorOccurred.addListener(fail, filter);
    web.onBeforeRedirect.addListener(moved, filter);
    // Show a busy page four times a second, not once for each request.
    const timer = setInterval(() => {
      if (!wait.current.length) return;
      const more = wait.current.splice(0).reverse();
      setRows((old) => [...more, ...old].slice(0, limit));
    }, 250);
    return () => {
      web.onCompleted.removeListener(done);
      web.onErrorOccurred.removeListener(fail);
      web.onBeforeRedirect.removeListener(moved);
      clearInterval(timer);
    };
  }, [on]);
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => (show === "all" || (show === "blocked" ? r.what === "blocked" || r.what === "replaced" : r.what === "loaded")) &&
      (!q || r.url.toLowerCase().includes(q) || r.page.includes(q)));
  }, [rows, show, query]);
  return (
    <section className="settingsCard requestLog" aria-label="Live requests">
      <div className="cardHeader">
        <div>
          <h2>Live requests</h2>
          <small>See what pages ask for, and why something is missing. Shuttle keeps these rows only while this page is open.</small>
        </div>
        <div className="rowControls">
          {rows.length > 0 && <button type="button" className="btnSecondary" onClick={() => setRows([])}>Clear</button>}
          <button type="button" className={on ? "btnSecondary" : "btnPrimary"} aria-pressed={on} onClick={() => setOn(!on)}>{on ? "Stop" : "Start watching"}</button>
        </div>
      </div>
      {(on || rows.length > 0) && (
        <>
          <div className="debugControls">
            <div className="segmentedRow" role="group" aria-label="Show requests">
              {[["blocked", "Blocked"], ["loaded", "Loaded"], ["all", "All"]].map(([id, label]) => (
                <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)}>{label}</button>
              ))}
            </div>
            <input aria-label="Search requests" placeholder="Search by site or address" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {found.length ? (
            <ol className="requests">
              {found.slice(0, 200).map((r) => {
                const rule = s.custom.find((x) => covers(x.host, r.host)), block = r.what === "loaded";
                return (
                  <li key={r.id} className={r.what}>
                    <time>{new Date(r.at).toLocaleTimeString()}</time>
                    <em>{r.what}</em>
                    <span title={r.url}><b>{r.host}</b>{r.url.slice(r.url.indexOf(r.host) + r.host.length)}<small>{names[r.type] || r.type} · on {r.page}</small></span>
                    {r.what !== "failed" && r.type !== "main_frame" && (
                      <button type="button" className="btnSecondary" disabled={busy || (!!rule && rule.allow !== block)} aria-label={(block ? "Always block " : "Always allow ") + r.host}
                        onClick={() => void run("custom", true, { host: r.host, allow: !block })}>
                        {rule && rule.allow !== block ? (rule.allow ? "Allowed" : "Blocked") : block ? "Block" : "Allow"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mutedCopy">{on ? "Open or reload a website in another tab. Requests appear here." : "No matching requests."}</p>
          )}
        </>
      )}
    </section>
  );
}
