import { picked } from "./layout";
type Hidden = { node: WeakRef<HTMLElement | SVGElement>; display: string; priority: string; selector: string };
// A name with a long number or a random look changes with every visit, so skip it.
const steady = (name: string) => /^[a-z][\w-]{1,48}$/i.test(name) && !/\d{3}|^(?:css|sc|jsx|jss|emotion)-|[a-z]\d[a-z]|[a-z][A-Z]{2,}[a-z]|^[a-z]{1,2}[A-Z]\w{3,6}$/.test(name);
const countOf = (selector: string) => document.querySelectorAll(selector).length;
const ownPart = (el: Element) => el.localName + [...el.classList].filter(steady).slice(0, 3).map((x) => "." + CSS.escape(x)).join("");
/** Write a short selector for one element that should still work after a reload. */
function selectorFor(el: Element) {
  if (steady(el.id) && countOf("#" + CSS.escape(el.id)) === 1) return "#" + CSS.escape(el.id);
  let path = "";
  for (let at: Element | null = el, depth = 0; at && at !== document.body && depth < 6; at = at.parentElement, depth++) {
    if (at !== el && steady(at.id)) {
      const from = "#" + CSS.escape(at.id) + " > " + path;
      if (countOf(from) === 1) return from;
    }
    let part = ownPart(at);
    const next = path ? part + " > " + path : part;
    if (countOf(next) === 1) return next;
    const twins = [...(at.parentElement?.children || [])].filter((x) => x.localName === at!.localName);
    if (twins.length > 1) part += ":nth-of-type(" + (twins.indexOf(at) + 1) + ")";
    path = path ? part + " > " + path : part;
    if (countOf(path) === 1) return path;
  }
  return "body > " + path;
}
/** The other boxes of the same kind, such as every card in a list of promotions. */
function similarTo(el: Element) {
  const selector = ownPart(el);
  if (!selector.includes(".")) return null;
  const count = [...document.querySelectorAll(selector)].filter((x) => x === el || x.getClientRects().length).length;
  return count > 1 && count <= 200 ? { selector, count } : null;
}
const batches: Hidden[][] = [];
function restore(items: Hidden[]) {
  for (const item of items) {
    const el = item.node.deref();
    if (!el) continue;
    el.removeAttribute(picked);
    if (el.style.getPropertyValue("display") === "none" && el.style.getPropertyPriority("display") === "important")
      el.style.setProperty("display", item.display, item.priority);
  }
}
let close: (() => void) | undefined;
let available = false,
  reduce = false;

export function configurePicker(on: boolean, reduced: boolean) {
  available = on;
  reduce = reduced;
  if (on) return;

  close?.();
  for (const batch of batches) restore(batch);
  batches.length = 0;
}
function dissolve(r: DOMRect, layer: ShadowRoot) {
  const density = 14;
  for (let i = 0; i < density; i++) {
    const dot = document.createElement("i"),
      x = Math.random(),
      y = Math.random();
    Object.assign(dot.style, {
      position: "fixed",
      left: r.left + x * r.width + "px",
      top: r.top + y * r.height + "px",
      width: i % 3 === 0 ? "5px" : "4px",
      height: i % 3 === 0 ? "5px" : "4px",
      background: i % 2 ? "#76e2ff" : "#3b7cff",
      borderRadius: "999px",
      pointerEvents: "none",
      boxShadow: "0 0 6px #76e2ff88",
    });
    layer.append(dot);
    dot
      .animate(
        [
          { opacity: 0, transform: "scale(0.5)" },
          { opacity: 0.95, transform: "scale(1.1)", offset: 0.2 },
          {
            opacity: 0,
            transform:
              "translate(" +
              Math.round((x - 0.5) * 44) +
              "px,-" +
              Math.round(12 + 28 * y) +
              "px) scale(0.15)",
          },
        ],
        {
          duration: 460,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        },
      )
      .finished.then(() => dot.remove())
      .catch(() => dot.remove());
  }
}
function describeElement(el: Element, r: DOMRect) {
  const tag = el.tagName.toLowerCase();
  const id = el.id ? "#" + el.id.slice(0, 18) : "";
  const cls =
    !id && typeof el.className === "string" && el.className.trim()
      ? "." + el.className.trim().split(/\s+/)[0].slice(0, 18)
      : "";
  return `${tag}${id || cls} · ${Math.round(r.width)}×${Math.round(r.height)}`;
}
/** Say that the choice is saved, with one tap to take it back. */
function showSaved(selectors: string[]) {
  const host = document.createElement("div"), root = host.attachShadow({ mode: "closed" });
  host.style.cssText = "all:initial!important;position:fixed!important;right:18px!important;bottom:18px!important;z-index:2147483647!important";
  const style = new CSSStyleSheet();
  style.replaceSync(`p{margin:0;display:flex;align-items:center;gap:12px;background:rgba(10,27,62,.94);color:#eef6ff;border:1px solid rgba(118,226,255,.35);border-radius:14px;padding:10px 12px 10px 16px;box-shadow:0 14px 36px rgba(5,14,34,.45);font:600 13px/1.35 system-ui}
    button{height:32px;background:#76e2ff;color:#082042;border:0;border-radius:9px;padding:0 12px;font:650 13px system-ui;cursor:pointer}button:focus-visible{outline:2px solid #fff;outline-offset:2px}`);
  root.adoptedStyleSheets = [style];
  const line = document.createElement("p"), undo = document.createElement("button");
  line.setAttribute("role", "status");
  line.textContent = "Hidden on this site from now on";
  undo.textContent = "Undo";
  undo.onclick = () => {
    void chrome.runtime.sendMessage({ kind: "show-again", selectors }).catch(() => {});
    restore(batches.pop() || []);
    host.remove();
  };
  line.append(undo);
  root.append(line);
  document.documentElement.append(host);
  setTimeout(() => host.remove(), 8000);
}
export function openPicker() {
  if (!available) return false;
  close?.();

  const host = document.createElement("div"),
    root = host.attachShadow({ mode: "open" });
  host.style.cssText =
    "all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important";
  document.documentElement.append(host);
  const style = new CSSStyleSheet();
  style.replaceSync(`
    :host{color-scheme:dark}*{box-sizing:border-box}
    section{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);max-width:95vw;pointer-events:auto;display:flex;align-items:center;gap:8px;background:rgba(10,27,62,.94);backdrop-filter:blur(12px);color:#eef6ff;border:1px solid rgba(118,226,255,.35);border-radius:16px;padding:9px 11px;box-shadow:0 14px 36px rgba(5,14,34,.55);font:600 13px/1.35 system-ui}
    span{padding:0 6px;min-width:118px}small{display:block;font-size:10.5px;color:#a8c4ec;font-weight:500}
    button{height:34px;min-width:36px;background:#1e3966;border:1px solid rgba(255,255,255,.1);color:#fff;border-radius:9px;cursor:pointer;font:650 13px system-ui;padding:0 11px;transition:transform .14s ease,background-color .16s ease}
    button:hover:not(:disabled){background:#294c84}button:active:not(:disabled){transform:scale(.96)}button:disabled{opacity:.4;cursor:default}button:focus-visible{outline:2px solid #76e2ff;outline-offset:2px}
    button[hidden]{display:none}button:first-of-type{background:#76e2ff;color:#082042;border-color:transparent}button:first-of-type:hover:not(:disabled){background:#9aeaff}
    b{position:fixed;border:2px solid #76e2ff;background:rgba(59,124,255,.16);pointer-events:none;border-radius:6px;box-shadow:0 0 0 1px rgba(8,24,56,.45)}
    b.hover{border-style:dashed;background:rgba(118,226,255,.08)}
    em{position:fixed;pointer-events:none;font:600 11px/1.2 ui-monospace,system-ui,monospace;font-style:normal;background:#0a1d44;color:#d8f4ff;border:1px solid rgba(118,226,255,.45);border-radius:6px;padding:3px 7px;box-shadow:0 4px 12px rgba(0,0,0,.35);white-space:nowrap}
  `);
  root.adoptedStyleSheets = [style];
  const bar = document.createElement("section");
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Hide page elements");
  root.append(bar);
  const info = document.createElement("span");
  info.setAttribute("aria-live", "polite");
  bar.append(info);
  const controls = (label: string, glyph: string, fn: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.title = label;
    b.setAttribute("aria-label", label);
    b.textContent = glyph;
    b.onclick = fn;
    bar.append(b);
    return b;
  };
  const selected: Hidden[] = [];
  let alike: ReturnType<typeof similarTo> = null, saved: string[] = [];
  let hover: Element | null = null,
    frame = 0;
  const outline = (el: Element, cls: string) => {
    const r = el.getBoundingClientRect(),
      box = document.createElement("b");
    box.className = cls;
    Object.assign(box.style, {
      left: r.left + "px",
      top: r.top + "px",
      width: r.width + "px",
      height: r.height + "px",
    });
    root.append(box);
    if (r.width >= 12 && r.height >= 12) {
      const tag = document.createElement("em");
      tag.textContent = describeElement(el, r);
      const top = r.top > 28 ? r.top - 24 : Math.min(window.innerHeight - 28, r.bottom + 6);
      const left = Math.max(8, Math.min(window.innerWidth - 220, r.left));
      Object.assign(tag.style, { left: left + "px", top: top + "px" });
      root.append(tag);
    }
  };
  const paint = () => {
    frame = 0;
    root.querySelectorAll("b,em").forEach((e) => e.remove());
    if (hover && hover.isConnected) outline(hover, "hover");
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  const refresh = () => {
    info.textContent = selected.length
      ? selected.length + (selected.length === 1 ? " item hidden" : " items hidden")
      : "Click to hide";
    const tip = document.createElement("small");
    tip.textContent = selected.length
      ? "Save it, or hide it until you reload"
      : "Esc cancels · ⌘Z / Ctrl+Z undoes";
    info.append(tip);
    always.disabled = confirm.disabled = !selected.length;
    all.hidden = !alike;
    if (alike) all.textContent = "All " + alike.count + " like this";
    undo.disabled = !batches.length && !selected.length;
    schedule();
  };
  const undoLast = () => {
    alike = null;
    if (selected.length) {
      // "All like this" added one group with one selector, so undo takes the group.
      const { selector } = selected[selected.length - 1];
      let from = selected.length - 1;
      while (from && selected[from - 1].selector === selector) from--;
      restore(selected.splice(from));
    }
    else restore(batches.pop() || []);
    refresh();
  };
  const always = controls("Always hide on this site", "Always hide", async () => {
    const selectors = [...new Set(selected.map((x) => x.selector))];
    const answer = await chrome.runtime.sendMessage({ kind: "keep-hidden", selectors }).catch(() => null);
    if (!answer?.ok) {
      info.textContent = answer?.error || "Shuttle could not save this. Reload the page and try again.";
      return;
    }
    saved = selectors;
    batches.push(selected.splice(0));
    close?.();
    showSaved(saved);
  });
  const all = controls("Hide every item like this", "", () => {
    if (!alike) return;
    const { selector } = alike, last = selected.pop();
    if (last) restore([last]);
    for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement || el instanceof SVGElement) hideNow(el, selector);
    alike = null;
    refresh();
  });
  const confirm = controls("Confirm hide", "Until reload", () => {
    if (!selected.length) return;
    batches.push(selected.splice(0));
    close?.();
  });
  const cancel = controls("Cancel selection", "Cancel", () => close?.());
  const undo = controls("Restore last hidden group", "Undo", undoLast);
  const prior = document.activeElement;
  const hideNow = (el: HTMLElement | SVGElement, selector: string) => {
    selected.push({
      node: new WeakRef(el),
      display: el.style.getPropertyValue("display"),
      priority: el.style.getPropertyPriority("display"),
      selector,
    });
    el.setAttribute(picked, "");
    el.style.setProperty("display", "none", "important");
  };
  const target = (e: Event) => {
    const el = e.composedPath()[0];
    if (el instanceof HTMLElement && frameCovers.has(el)) return frameCovers.get(el)!;
    if (e.composedPath().includes(host)) return null;
    return el instanceof Element &&
      el !== host &&
      el !== document.documentElement &&
      el !== document.body
      ? el
      : null;
  };
  const move = (e: Event) => {
    hover = target(e);
    schedule();
  };
  const stop = (e: Event) => {
    if (e.target !== host || target(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };
  const select = (e: Event) => {
    if (e.target === host && !target(e)) return;
    stop(e);
    const el = target(e);
    if (!(el instanceof HTMLElement || el instanceof SVGElement)) return;
    const rect = el.getBoundingClientRect();
    alike = similarTo(el);
    hideNow(el, selectorFor(el));
    hover = null;
    if (!reduce && !matchMedia("(prefers-reduced-motion: reduce)").matches) dissolve(rect, root);
    refresh();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      close?.();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.stopImmediatePropagation();
      undoLast();
    } else if (e.key === "Enter" && e.target !== host) select(e);
  };
  const frameCovers = new Map<HTMLElement, Element>();
  function coverFrames() {
    for (const cover of frameCovers.keys()) cover.remove();
    frameCovers.clear();
    for (const frameEl of document.querySelectorAll("iframe,object,embed")) {
      const r = frameEl.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const cover = document.createElement("div");
      Object.assign(cover.style, {
        position: "fixed",
        pointerEvents: "auto",
        cursor: "crosshair",
        left: r.left + "px",
        top: r.top + "px",
        width: r.width + "px",
        height: r.height + "px",
      });
      root.insertBefore(cover, bar);
      frameCovers.set(cover, frameEl);
    }
  }
  const events = new AbortController(),
    capture = { capture: true, signal: events.signal };
  window.addEventListener("pointermove", move, capture);
  window.addEventListener("click", select, capture);
  for (const type of [
    "pointerdown",
    "pointerup",
    "mousedown",
    "mouseup",
    "contextmenu",
    "auxclick",
  ])
    window.addEventListener(type, stop, capture);
  window.addEventListener("scroll", schedule, capture);
  window.addEventListener("resize", schedule, capture);
  window.addEventListener("keydown", key, capture);
  close = () => {
    restore(selected.splice(0));
    frameObserver.disconnect();
    events.abort();
    cancelAnimationFrame(frame);
    host.remove();
    close = undefined;
    if (prior instanceof HTMLElement && prior.isConnected)
      prior.focus({ preventScroll: true });
  };
  const frameObserver = new ResizeObserver(coverFrames);
  for (const el of document.querySelectorAll("iframe,object,embed")) frameObserver.observe(el);
  window.addEventListener("scroll", coverFrames, capture);
  window.addEventListener("resize", coverFrames, capture);
  coverFrames();
  refresh();
  cancel.focus({ preventScroll: true });
  return true;
}
