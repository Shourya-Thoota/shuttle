import { useEffect, useState } from "react";

export function SecurityEvents() {
  const [events, show] = useState<{ at: number; kind: string }[]>([]);
  useEffect(() => {
    const refresh = () =>
      void chrome.storage.session
        .get("securityEvents")
        .then((d) => show((d.securityEvents || []) as typeof events));
    refresh();
    chrome.storage.onChanged.addListener(refresh);
    return () => chrome.storage.onChanged.removeListener(refresh);
  }, []);
  return (
    <section className="settingsCard">
      <h2>Security events</h2>
      <p className="mutedCopy">
        {events.length ? "The last 30 alerts since the browser started, without website addresses." : "No alerts since the browser started."}
      </p>
      {events.map((e, i) => (
        <div key={i} className="row">
          <b>{e.kind}</b>
          <small>{new Date(e.at).toLocaleString()}</small>
        </div>
      ))}
      {!!events.length && (
        <button
          type="button"
          className="btnSecondary"
          onClick={() => chrome.storage.session.remove("securityEvents")}
        >
          Clear events
        </button>
      )}
    </section>
  );
}
