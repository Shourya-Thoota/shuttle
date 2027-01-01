// Page hiding for every document, including ad frames. It is separate from the
// main content script so a frame loads only this small file.
import "../ublock/js/scripting/css-procedural-api.js";
import { searchRoom, searchUI, anyKey, ownSelectors, pageHosts, siteFilters, siteLevel, siteStorageKeys, type Task, type View } from "./page";
import { find, needsAttributes, parseProcedural } from "./procedural";
import { survey, type Generic } from "./survey";
declare const __GENERIC__: Generic;

const rule = "{display:none!important}";
const mark = "data-s" + crypto.getRandomValues(new Uint32Array(2)).join("");
const { host, top } = pageHosts();
const framed = window !== window.top;
let sheet: CSSStyleSheet | undefined;
let stops: (() => void)[] = [];
let applied = "";
let waiting: string[] = [];
let sent: string[] = [];
let sendTimer = 0;
const roots = new Set<ShadowRoot>();
let enteredRoot = (_: ShadowRoot) => {};

// The larger optional lists come in their own files, which load only when they are on.
const more: Generic[] = [];
const shared = globalThis as { shuttleAdd?: (g: Generic) => void; shuttleWait?: Generic[] };
shared.shuttleAdd = (generic) => {
  more.push(generic);
  applied = "";
  void load();
};
more.push(...(shared.shuttleWait || []));

/** Keep the sheet in place when a page replaces its own list of sheets. */
function keepSheet() {
  if (!sheet) return;
  for (const tree of [document, ...roots])
    if (!tree.adoptedStyleSheets.includes(sheet)) tree.adoptedStyleSheets = [...tree.adoptedStyleSheets, sheet];
}
/** Add the starting set in one step. Chrome skips a rule that it cannot read. */
function start(rules: string[]) {
  const css = rules.join("\n");
  sheet!.replaceSync(css);
  keepSheet();
  // Every new user style makes Chrome restyle the page, so send this set at once,
  // before the content arrives. A page can have dozens of frames, and few of them
  // fight a blocker. Save the message there.
  if (framed) return;
  waiting.push(css);
  send();
}
function hide(selectors: string[], style = rule) {
  if (!sheet || !selectors.length) return;
  const good: string[] = [];
  for (const selector of selectors)
    try {
      // One invalid selector must not disable the others.
      sheet.insertRule(selector + style);
      good.push(selector);
    } catch {}
  keepSheet();
  // The sheet above works at once. Chrome then adds the same rules as user styles,
  // which the page cannot read, remove or override.
  if (!good.length) return;
  waiting.push(good.join(",") + style);
  sendTimer ||= window.setTimeout(send, 30);
}
/** Add ready style text, which can hold several rules. */
function addStyle(css: string) {
  if (!sheet) return;
  const read = new CSSStyleSheet();
  read.replaceSync(css);
  for (const { cssText } of read.cssRules) sheet.insertRule(cssText);
  keepSheet();
  waiting.push(css);
  sendTimer ||= window.setTimeout(send, 30);
}
function send() {
  sendTimer = 0;
  const add = waiting;
  waiting = [];
  sent.push(...add);
  void chrome.runtime?.sendMessage({ kind: "page-css", add }).catch(() => {});
}

/** A hidden AI answer can leave its box behind, with its padding. Close the boxes that show nothing else. */
function closeEmpty(selectors: string[]) {
  const attr = mark + "-empty", answers = selectors.join(",");
  hide([`[${attr}]`]);
  const unseen = (el: Element) => el.matches("script,style,template,noscript") || el.hasAttribute(attr) || getComputedStyle(el).display === "none";
  let timer = 0;
  const check = () => {
    timer = 0;
    // Open them all first, so a box that has something to show again comes back.
    for (const el of document.querySelectorAll(`[${attr}]`)) el.removeAttribute(attr);
    for (const answer of document.querySelectorAll(answers)) {
      for (let box = answer.parentElement; box && !box.matches("body,main,form,#search,#rcnt,#center_col"); box = box.parentElement) {
        if ([...box.childNodes].some((x) => x.nodeType === Node.TEXT_NODE && x.textContent!.trim()) || ![...box.children].every(unseen)) break;
        box.setAttribute(attr, "");
      }
    }
  };
  const observer = new MutationObserver(() => (timer ||= window.setTimeout(check, 150)));
  observer.observe(document, { childList: true, subtree: true });
  timer = window.setTimeout(check, 50);
  return () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const el of document.querySelectorAll(`[${attr}]`)) el.removeAttribute(attr);
  };
}

/** Run the filters that need more than CSS, now and after the page changes. */
function watchSteps(filters: string[]) {
  const parsed = filters.map(parseProcedural).filter((x) => x !== null);
  if (!parsed.length) return () => {};
  const ours = new Map<Element, string>();
  const styles = [...new Set(parsed.filter((x) => x.action[0] === "style").map((x) => x.action[1]))];
  styles.forEach((style, i) => hide([`[${mark}-${i}]`], "{" + style + "}"));
  let timer = 0, cost = 0;
  const check = () => {
    timer = 0;
    const began = performance.now(), now = new Map<Element, string>();
    for (const { action, css, chains } of parsed) {
      let found: Element[] = [];
      try {
        found = css ? [...document.querySelectorAll(css)] : chains.flatMap((x) => find(x) as Element[]);
      } catch {
        continue;
      }
      const [name, value] = action;
      for (const el of found) {
        if (name === "remove") el.remove();
        else if (name === "remove-class") el.classList.remove(...value.split("|"));
        else if (name === "remove-attr") for (const x of value.split("|")) el.removeAttribute(x);
        else if (el !== document.documentElement && (name === "style" || el !== document.body)) now.set(el, name === "style" ? mark + "-" + styles.indexOf(value) : mark);
        else if (name === "style") now.set(el, mark + "-" + styles.indexOf(value));
      }
    }
    for (const [el, name] of ours) if (now.get(el) !== name) el.removeAttribute(name), ours.delete(el);
    for (const [el, name] of now) if (!ours.has(el)) el.setAttribute(name, ""), ours.set(el, name);
    cost = performance.now() - began;
  };
  const observer = new MutationObserver(() => {
    // Look less often when one look costs more, so a heavy page stays smooth.
    timer ||= window.setTimeout(check, Math.min(2000, 100 + cost * 12) * (document.hidden ? 4 : 1));
  });
  observer.observe(document, {
    childList: true, subtree: true, characterData: true,
    ...(parsed.some(needsAttributes) ? { attributes: true, attributeFilter: ["class", "style", "id", "hidden"] } : {}),
  });
  check();
  return () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const [el, name] of ours) el.removeAttribute(name);
  };
}

// The packaged filters that need more than CSS run on the engine of uBlock Origin.
// Use "self", as the engine does. In Firefox it is not the same object as "globalThis".
type Engine = { addDeclaratives(x: Task[]): void; addProcedurals(x: Task[]): void; onDOMChanged(x: MutationRecord[]): void; reset(): Promise<void> };
const ublock = self as unknown as { cssAPI: { insert: (css: string) => void }; ProceduralFiltererAPI: new () => Engine };
ublock.cssAPI = { insert: addStyle };
function watchTasks(tasks: Task[]) {
  const engine = new ublock.ProceduralFiltererAPI(), rest = tasks.filter((x) => !x.cssable);
  engine.addDeclaratives(tasks.filter((x) => x.cssable));
  if (!rest.length) return () => {};
  engine.addProcedurals(rest);
  // The engine watches the document. A filter that looks inside a component also
  // has to run again when that component changes.
  const inside = new MutationObserver((records) => engine.onDOMChanged(records));
  if (JSON.stringify(rest).includes('["shadow"')) {
    enteredRoot = (root) => inside.observe(root, { childList: true, subtree: true });
    roots.forEach(enteredRoot);
  }
  return () => {
    enteredRoot = () => {};
    inside.disconnect();
    void engine.reset();
  };
}

function stop() {
  for (const end of stops) end();
  stops = [];
  clearTimeout(sendTimer);
  sendTimer = 0;
  waiting = [];
  if (sheet) for (const tree of [document, ...roots]) tree.adoptedStyleSheets = tree.adoptedStyleSheets.filter((x) => x !== sheet);
  sheet = undefined;
  const remove = sent;
  sent = [];
  if (remove.length) void chrome.runtime?.sendMessage({ kind: "page-css", remove }).catch(() => {});
}

async function load() {
  const data = await chrome.storage.local.get(["cosmetic", ...siteStorageKeys(host)]);
  const view = data.cosmetic as View | undefined;
  const { on, level, enabled, extra } = siteLevel(view, top);
  const ads = on && level !== "Low";
  const cookies=enabled&&!!view?.cookies;
  const ai=enabled&&!!view?.ai&&level!=="Off";
  const hiding=ads||cookies||ai;
  const site = siteFilters(data, host, extra, location.pathname,cookies,ads,ai);
  const own = ownSelectors(view, host, top, site);
  const key = JSON.stringify([enabled, ads,cookies, ai, extra, more.length, own.known, own.mine, own.mineSteps]);
  if (key === applied) return;
  applied = key;
  stop();
  if (!enabled || (!hiding && !own.mine.length && !own.mineSteps.length)) return;
  sheet = new CSSStyleSheet();
  const generics = [...(ai?(data.aiGeneric as Generic[]||[]):[]),...(cookies?(data.cookieGeneric as Generic[]||[]):[]),...(ads?[__GENERIC__, ...(data[anyKey] ? [data[anyKey] as Generic] : []), ...(extra ? more : [])]:[])];
  const allowed = (list: string[]) => list.filter((x) => x && !site.except.has(x) && !own.mineOff.has(x));
  const listedHere = hiding ? [...site.hide, ...(site.generic ? generics.flatMap((x) => x.loose.split("\n")) : [])] : [];
  start([
    ...[`[${mark}]`, ...own.known, ...allowed(ai?[...listedHere,...searchUI(host)]:listedHere)].map((x) => x + rule),
    ...(hiding ? site.style.map(([selector, style]) => selector + "{" + style + "}") : []),
    ...(ai ? searchRoom(host) : []),
  ]);
  if (ai && searchUI(host).length) stops.push(closeEmpty(searchUI(host).filter((x) => !site.except.has(x) && !own.mineOff.has(x))));
  // The user's own selectors stay apart, so a mistake in one affects only that one.
  hide(own.mine);
  const steps = [...(hiding ? site.steps : []), ...own.mineSteps];
  if (steps.length) stops.push(watchSteps(steps));
  if (hiding && site.tasks.length) stops.push(watchTasks(site.tasks));
  if (hiding && site.generic)
    stops.push(survey(generics, (list) => hide(allowed(list)), (root) => {
      roots.add(root);
      keepSheet();
      enteredRoot(root);
    }));
}
void load();

// Chrome fills a blocked frame with a grey error page. Remove that box instead.
chrome.runtime.onMessage.addListener((m, sender) => {
  if (sender.id !== chrome.runtime.id || m.kind !== "blocked-frame" || !sheet) return;
  for (const frame of document.querySelectorAll("iframe"))
    if (frame.src === m.url) frame.setAttribute(mark, "");
});
// A blocked picture leaves a broken icon or an empty box. Ask which ones Shuttle
// blocked, because a picture can also fail for another reason.
let broken: HTMLImageElement[] = [];
document.addEventListener("error", (e) => {
  const image = e.target;
  if (!(image instanceof HTMLImageElement) || !sheet || !/^https?:/.test(image.currentSrc || image.src)) return;
  if (broken.push(image) > 1) return;
  setTimeout(async () => {
    const list = broken.slice(0, 100);
    broken = [];
    const urls = list.map((x) => x.currentSrc || x.src);
    const blocked = await chrome.runtime?.sendMessage({ kind: "was-blocked", urls }).catch(() => null);
    if (Array.isArray(blocked)) list.forEach((x, i) => blocked[i] && (x.currentSrc || x.src) === urls[i] && x.setAttribute(mark, ""));
  }, 80);
}, true);
// A page that loaded before the filter buckets finished installing picks them
// up here. Frames also wait for this one event.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.hideBuild) return;
  applied = "";
  void load();
});
// Only the top page follows live settings. A frame gets new settings when it loads.
if (!framed)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.cosmetic) void load();
  });
