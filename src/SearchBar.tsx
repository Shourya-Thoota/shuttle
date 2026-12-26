// The search bar of the dashboard. It finds settings, pages and your own site rules.
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "./icons";
import { find, type Found } from "./search";
import type { Settings } from "./state";

export function SearchBar({ s, pages, icons, open }: { s: Settings; pages: string[]; icons: Record<string, IconName>; open: (x: Found) => void }) {
  const [text, write] = useState(""), [at, move] = useState(0), [shown, show] = useState(false);
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => find(text, s, pages), [text, s, pages]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]");
      if ((e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) || (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && show(false);
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", away);
    };
  }, []);
  const choose = (x?: Found) => {
    if (!x) return;
    write("");
    show(false);
    input.current?.blur();
    open(x);
  };
  const list = shown && !!text.trim();
  return (
    <div className="searchBar" role="search" ref={box} onBlur={(e) => e.relatedTarget && !box.current?.contains(e.relatedTarget) && show(false)}>
      <Icon name="search" size={18} />
      <input
        ref={input} type="text" role="combobox" autoComplete="off" spellCheck={false} aria-label="Search settings" placeholder="Search settings, pages and sites"
        aria-expanded={list} aria-controls="searchResults" aria-autocomplete="list" aria-activedescendant={list && results.length ? "found" + at : undefined}
        value={text} onFocus={() => show(true)}
        onChange={(e) => { write(e.target.value); move(0); show(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (results.length) move((at + (e.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
          } else if (e.key === "Enter") choose(results[at]);
          else if (e.key === "Escape") { if (text) write(""); else input.current?.blur(); }
        }}
      />
      {text ? <button type="button" className="searchClear" aria-label="Clear search" onClick={() => { write(""); input.current?.focus(); }}><Icon name="close" size={14} /></button> : <kbd aria-hidden="true">/</kbd>}
      {list && (
        <div className="searchPanel">
          <ul id="searchResults" role="listbox" aria-label="Search results">
            {results.map((x, i) => (
              <li key={x.page + x.name} id={"found" + i} role="option" aria-selected={i === at} onPointerMove={() => at !== i && move(i)} onClick={() => choose(x)}>
                <span className="searchIcon"><Icon name={x.host ? "globe" : icons[x.page]} size={17} /></span>
                <span><b>{x.name}</b><small>{x.about}</small></span>
                {x.name !== x.page && <em>{x.page}</em>}
              </li>
            ))}
          </ul>
          {!results.length && <p role="status">Nothing found for “{text.trim()}”. Try a shorter word.</p>}
        </div>
      )}
    </div>
  );
}

const read = (e: Element) => (e.textContent || "").trim().toLowerCase();
/** Scroll to a setting by its words and light it up for a moment. Some pages load a little later. */
export function pointTo(name: string, tries = 20) {
  const want = name.toLowerCase(), main = document.querySelector(".dashMain");
  const hits = [...(main?.querySelectorAll("h2, h3, h4, b, summary, button") || [])].filter((e) => !e.closest(".searchBar"));
  const hit = hits.find((e) => read(e) === want) || hits.find((e) => read(e).startsWith(want));
  if (!hit) {
    if (tries) setTimeout(() => pointTo(name, tries - 1), 120);
    return;
  }
  for (let d = hit.closest("details"); d; d = d.parentElement?.closest("details") || null) d.open = true;
  const spot = hit.closest<HTMLElement>(".row, .vpnSubHead, .segmentedRow, summary") || (hit.matches("h2, h3") && hit.closest<HTMLElement>("section, form")) || (hit as HTMLElement);
  const calm = document.documentElement.dataset.reduced === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  spot.scrollIntoView({ block: spot.offsetHeight > innerHeight * 0.7 ? "start" : "center", behavior: calm ? "auto" : "smooth" });
  spot.querySelector<HTMLElement>("button:not(:disabled), input, select")?.focus({ preventScroll: true });
  spot.classList.remove("found");
  void spot.offsetWidth;
  spot.classList.add("found");
  setTimeout(() => spot.classList.remove("found"), 2600);
}
