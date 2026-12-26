import {Notice} from "./Notice";
import { useEffect, useState } from "react";
import { getHistory, historyKey, type Activity } from "./history";
import { Icon } from "./icons";
import { Setting, Switch } from "./ui";

export function ActivityPanel({ owner }: { owner?: string }) {
  const [h, set] = useState<Activity>(),
    [range, days] = useState(7),
    [target, select] = useState("all"),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      getHistory(owner)
        .then((data) => {
          if (alive) set(data);
        })
        .catch(() => warn("Unable to read local history."));
    const listener = (changes: Record<string, unknown>) => {
      if (changes[historyKey(owner)]) void load();
    };
    void load();
    chrome.storage.onChanged.addListener(listener);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(listener);
    };
  }, [owner]);
  if (!h) return <p>{error || "Loading activity…"}</p>;
  async function act(action: string, value: unknown) {
    wait(true);
    warn("");
    try {
      const result = await chrome.runtime.sendMessage({
        kind: "history-control",
        owner,
        action,
        value,
      });
      if (!result?.ok)
        throw Error(result?.error || "Reopen the dashboard and try again.");
      if (action === "erase" || action === "share") select("all");
    } catch (e) {
      warn(String(e));
    } finally {
      wait(false);
    }
  }
  const devices = { [h.id]: h, ...h.others };
  const selected = Object.hasOwn(devices, target) ? target : "all";
  const series = Array.from({ length: range }, (_, i) => {
    const date = new Date(Date.now() - (range - i - 1) * 86400000)
      .toISOString()
      .slice(0, 10);
    const counts = [0, 0, 0].map((_, j) =>
      Object.entries(devices).reduce(
        (n, [id, d]) =>
          n +
          (selected === "all" || selected === id ? d.days[date]?.[j] || 0 : 0),
        0,
      ),
    );
    return { date, counts, total: counts.reduce((a, b) => a + b, 0) };
  });
  const max = Math.max(1, ...series.map((s) => s.total));
  const labels = ["Ads", "Trackers", "Other"],
    colors = ["var(--accent)", "#169679", "#cf8021"];
  const total = series.reduce((a, b) => a + b.total, 0);
  const erase = (id: string) => {
    if (
      confirm(
        id === "all"
          ? "Delete activity on all devices, including synced history? The blocked total of your account starts again at 0. This cannot be undone."
          : "Delete activity for " +
              devices[id].name +
              "? This cannot be undone.",
      )
    )
      void act("erase", id);
  };
  return (
    <section
      className="settingsCard activityPanel"
      aria-label="Blocking activity"
    >
      <h2>Blocking activity</h2>
      <fieldset disabled={busy}>
        {!h.since ? (
          <div className="chartLock">
            <Icon name="lock" />
            <strong>Activity history is off</strong>
            <p>
              Allow Shuttle to count ads and trackers from now on. No URLs or
              page contents are saved in this chart.
            </p>
            <button className="btnPrimary" onClick={() => act("record", true)}>
              Enable activity history
            </button>
          </div>
        ) : (
          <>
            <div className="chartControls">
              <strong>{total.toLocaleString()} blocked</strong>
              <select
                aria-label="Date range"
                value={range}
                onChange={(e) => days(+e.target.value)}
              >
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
              </select>
              <select
                aria-label="Activity device"
                value={selected}
                onChange={(e) => select(e.target.value)}
              >
                <option value="all">All devices</option>
                {Object.entries(devices).map(([id, d]) => (
                  <option key={id} value={id}>
                    {d.name}
                    {id === h.id ? " (here)" : ""}
                  </option>
                ))}
              </select>
            </div>
            {total ? (
              <>
                <div className="dailyChart">
                  {series.map((s) => {
                    const tip =
                      s.date +
                      " · " +
                      s.counts.map((n, i) => n + " " + labels[i]).join(", ");
                    return (
                      <span
                        key={s.date}
                        title={tip}
                        tabIndex={0}
                        aria-label={tip}
                      >
                        {s.counts.map((n, i) => (
                          <i
                            key={i}
                            style={{
                              background: colors[i],
                              height: (n / max) * 100 + "%",
                            }}
                          />
                        ))}
                      </span>
                    );
                  })}
                </div>
                <div className="chartControls">
                  <small>{series[0].date}</small>
                  <small>Today · UTC</small>
                </div>
              </>
            ) : (
              <p>
                Nothing blocked in this period yet.
              </p>
            )}
            <div className="chartControls">
              {labels.map((l, i) => (
                <span key={l}>
                  <b style={{ color: colors[i] }}>●</b> {l}{" "}
                  {series.reduce((a, b) => a + b.counts[i], 0)}
                </span>
              ))}
            </div>
            <button
              className="btnSecondary"
              onClick={() => act("record", false)}
            >
              Disable activity history
            </button>
          </>
        )}
        <p className="mutedCopy">
          Shuttle keeps one number a day for each kind, for 30 days. If you turn
          history off, the saved counts stay until they expire or you delete them.
        </p>
        {owner && (
          <>
            <Setting name="Automatic sync" about="Every five minutes and after changes">
              <Switch label="Automatic sync" on={!h.syncPaused} click={() => void act("pause", !h.syncPaused)} />
            </Setting>
            <Setting name="Sync daily counts" about={!h.since && !h.share ? "Turn activity history on first" : "Adds the saved daily counts and this device’s name to account sync"}>
              <Switch label="Sync daily counts" on={h.share} disabled={!h.since && !h.share} click={() => void act("share", !h.share)} />
            </Setting>
          </>
        )}
        <div className="chartControls">
          <button
            type="button"
            className="btnSecondary"
            onClick={() => {
              const name = prompt("Activity device name", h.name);
              if (name?.trim()) act("name", name);
            }}
          >
            Rename {h.name}
          </button>
          {(h.epoch || Object.keys(h.days).length > 0) && (
            <button type="button" className="btnSecondary" onClick={() => erase(selected === "all" ? h.id : selected)}>
              Delete {selected === "all" ? "this" : "selected"} device history
            </button>
          )}
          {owner && (
            <button type="button" className="btnDanger" onClick={() => erase("all")}>
              Delete all synced history
            </button>
          )}
        </div>
        {error && <Notice warning title="Check settings" message={error}/>}
      </fieldset>
    </section>
  );
}
