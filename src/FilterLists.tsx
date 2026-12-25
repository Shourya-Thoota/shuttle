import { useEffect, useState } from "react";
import { coreLists, extras, listsOf, regionsFor } from "./lists";
import type { ListUpdate, SourceInfo } from "./live";
import type { Settings } from "./state";
import { Setting, Switch, type Run } from "./ui";
declare const __HOST_COUNT__: number;
declare const __LIST_COUNTS__: Record<string, number>;
declare const __LIST_DATE__: string;
declare const __FILTER_BUILD__: string;

const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

// Lists of one kind work together, so they share one switch.
const coreGroups = [
  { category: "ads", about: "Ads on most websites, and on YouTube, MSN and other sites that work around ad blockers" },
  { category: "trackers", about: "Trackers, analytics and hidden pixels, also those inside a site's own scripts" },
  { category: "malvertising", about: "Scam pages, fake downloads and harmful ads" },
];

export function FilterLists({ s, busy, run, open }: { s: Settings; busy: boolean; run: Run; open: (page: string) => void }) {
  const [update, setUpdate] = useState<ListUpdate>();
  const [info, setInfo] = useState<Record<string, SourceInfo>>({});
  const [address, setAddress] = useState("");
  const [near, setNear] = useState<string[]>([]);
  useEffect(() => {
    const read = () => void chrome.storage.local.get(["listUpdate", "sourceInfo"]).then((d) => {
      const found = d.listUpdate as ListUpdate | undefined;
      setUpdate(found?.build === __FILTER_BUILD__ ? found : undefined);
      setInfo((d.sourceInfo || {}) as Record<string, SourceInfo>);
    });
    const listen = (c: Record<string, unknown>) => {
      if (c.listUpdate || c.sourceInfo) read();
    };
    read();
    void chrome.i18n?.getAcceptLanguages?.().then((x) => setNear(regionsFor(x)));
    chrome.storage.onChanged.addListener(listen);
    return () => chrome.storage.onChanged.removeListener(listen);
  }, []);
  const trackers = s.categories.includes("trackers");
  // One switch can stand for more than one list. See lists.js.
  const added = (id: string) => listsOf(id).reduce((n, x) => n + (update?.lists[x]?.added || 0), 0);
  const size = (id: string) => listsOf(id).reduce((n, x) => n + (__LIST_COUNTS__[x] || 0), 0) + added(id);
  const filters = [...coreGroups.map((x) => x.category).filter((x) => s.categories.includes(x)), ...s.lists].reduce((n, id) => n + size(id), 0)
    + s.sources.reduce((n, x) => n + (x.on ? info[x.url]?.filters || 0 : 0), 0);
  const fresh = (id: string) => (added(id) ? " · " + added(id).toLocaleString() + " new since this release" : "");
  const list = (x: (typeof extras)[number]) => (
    <Setting key={x.id} name={x.name} about={<>{x.about}{fresh(x.id)}</>}>
      <span className="listSize">{size(x.id).toLocaleString()}</span>
      <Switch label={x.name} on={s.lists.includes(x.id)} disabled={busy} click={() => void run("list", !s.lists.includes(x.id), { name: x.id })} />
    </Setting>
  );
  const regions = extras.filter((x) => x.group === "region");
  const first = regions.filter((x) => s.lists.includes(x.id) || near.includes(x.id)), rest = regions.filter((x) => !first.includes(x));
  return (
    <div className="dashStack">
      <section className="settingsCard listHero" aria-label="Filter lists in use">
        <div>
          <strong>{filters.toLocaleString()}</strong>
          <span>filters in use</span>
        </div>
        <div>
          <strong>{__HOST_COUNT__.toLocaleString()}</strong>
          <span>ad and tracker hosts known</span>
        </div>
        <div>
          <strong>{day(update?.date || __LIST_DATE__)}</strong>
          <span>{s.checked ? "Checked " + new Date(s.checked).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Packaged with this version"}</span>
        </div>
        <button type="button" className="btnPrimary" disabled={busy} onClick={() => void run("update")}>
          {busy ? "Checking…" : "Check for updates"}
        </button>
      </section>
      {s.error && <p className="inlineAlert" role="alert">{s.error}</p>}

      <section className="settingsCard">
        <h2>Core lists</h2>
        {coreGroups.map(({ category, about }) => {
          const lists = coreLists.filter((x) => x.category === category), name = lists.map((x) => x.name).join(" + "), on = s.categories.includes(category);
          return (
            <Setting key={category} name={name} about={<>{about}{fresh(category)}</>}>
              <span className="listSize">{size(category).toLocaleString()}</span>
              {category === "malvertising"
                ? <span className="listAlways">Always on</span>
                : <Switch label={name} on={on} disabled={busy} click={() => void run("group", !on, { name: category })} />}
            </Setting>
          );
        })}
        <Setting name="Extra tracker hosts" about="More analytics and consent services. Turn it off if a sign-in or an embed stops working.">
          <Switch label="Extra tracker hosts" on={s.categories.includes("strict")} disabled={busy || !trackers} click={() => void run("category", !s.categories.includes("strict"), { name: "strict" })} />
        </Setting>
        <Setting name="Update every day" about="Downloads new filters from the list authors. Shuttle sends nothing about you.">
          <Switch label="Update every day" on={s.automatic} disabled={busy} click={() => void run("automatic", !s.automatic)} />
        </Setting>
      </section>

      <section className="settingsCard">
        <h2>Annoyances</h2>
        {extras.filter((x) => x.group === "annoyance").map(list)}
      </section>

      <section className="settingsCard">
        <h2>Languages and regions</h2>
        <p className="mutedCopy">Local ad networks need local lists. Turn on the languages you read.</p>
        {first.map(list)}
        <details className="moreLists">
          <summary>{first.length ? "Other languages" : "All languages"}</summary>
          {rest.map(list)}
        </details>
      </section>

      <section className="settingsCard">
        <h2>Your lists</h2>
        <p className="mutedCopy">Add a filter list or a hosts file by address. Use lists from people you trust, because a bad list can break websites.</p>
        <form className="addList" onSubmit={async (e) => {
          e.preventDefault();
          if (await run("source", true, { url: address })) setAddress("");
        }}>
          <input type="url" required aria-label="Filter list address" placeholder="https://example.com/filters.txt" value={address} onChange={(e) => setAddress(e.target.value)} />
          <button type="submit" className="btnPrimary" disabled={busy || !address.trim()}>{busy ? "Adding…" : "Add list"}</button>
        </form>
        {s.sources.map((x) => {
          const i = info[x.url];
          return (
            <Setting key={x.url} name={x.title} about={i?.error
              ? <span className="listError">{i.error}{i.date ? " The last good copy stays in use." : ""}</span>
              : <span title={x.url}>{new URL(x.url).hostname}{i ? " · updated " + day(i.date) + (i.skipped ? " · " + i.skipped.toLocaleString() + " lines not used" : "") : ""}</span>}>
              <span className="listSize">{(i?.filters || 0).toLocaleString()}</span>
              <Switch label={x.title} on={x.on} disabled={busy} click={() => void run("source", true, { url: x.url, on: !x.on })} />
              <button type="button" className="btnSecondary" disabled={busy} aria-label={"Remove " + x.title} onClick={() => void run("source", false, { url: x.url })}>Remove</button>
            </Setting>
          );
        })}
        <Setting name="My filters" about="Lines you write yourself, and everything you chose to always hide.">
          <button type="button" className="btnSecondary" onClick={() => open("My Filters")}>Edit</button>
        </Setting>
      </section>
    </div>
  );
}
