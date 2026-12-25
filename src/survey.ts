import { inTable, seed, slotOf, step } from "./buckets.js";

// EasyList has over 13,000 generic class and id names, and hundreds of ad links. A
// page uses only a few of them, so look up what the page really contains and style
// just that. Tokens are ".class", "#id" and "@link-host".
export type Generic = {
  /** Sorted lines: a token, or a token and its selectors, separated by tabs. */
  names: string;
  /** Bit table over the same tokens. A short list can go without one. */
  bits?: string;
  /** The few selectors that no name can find, one on each line. */
  loose: string;
};

/**
 * Binary search in one sorted string. There is no table to build, so a frame pays
 * nothing until it looks up a name. Returns the selectors for a token.
 */
export function listed(names: string, token: string): string[] {
  let low = 0, high = names.length - 1;
  while (low < high) {
    const start = names.lastIndexOf("\n", (low + high) >> 1);
    const end = names.indexOf("\n", start + 1);
    const line = names.slice(start + 1, end);
    const tab = line.indexOf("\t");
    const word = tab < 0 ? line : line.slice(0, tab);
    if (word === token)
      return tab < 0 ? [token[0] + CSS.escape(token.slice(1))] : line.slice(tab + 1).split("\t");
    if (word < token) low = end;
    else high = start;
  }
  return [];
}

const slice = 4; // Milliseconds of work before the page gets the thread back.
const burst = 100; // More changes than this in one batch: look at the page once instead.
const classSeed = seed("."), idSeed = seed("#"), hostSeed = seed("@");

/** The closed ones need Chrome's own helper, which only extensions can call. */
function shadowOf(el: Element) {
  if (el.shadowRoot) return el.shadowRoot;
  if (el.localName.indexOf("-") < 1) return null;
  try {
    return chrome.dom?.openOrClosedShadowRoot(el as HTMLElement) || (el as { openOrClosedShadowRoot?: ShadowRoot }).openOrClosedShadowRoot || null;
  } catch {
    return null;
  }
}

export function survey(
  generics: Generic[],
  found: (selectors: string[]) => void,
  entered: (root: ShadowRoot) => void = () => {},
) {
  const seen = new Set<string>(), roots = new Set<ShadowRoot>();
  const queue: (Element | ShadowRoot)[] = [];
  let batch: ArrayLike<Element> = [], at = 0, timer = 0, passTimer = 0, passEnd = 0;
  let hits: string[] = [];

  function look(kind: string, hash: number, text: string, from: number, to: number) {
    if (to <= from) return;
    const slot = slotOf(hash);
    let token = "";
    for (const { names, bits } of generics) {
      if (bits && !inTable(bits, slot)) continue;
      if (!token) {
        token = kind + text.slice(from, to);
        if (seen.has(token)) return;
        seen.add(token);
      }
      const list = listed(names, token);
      for (const selector of list) hits.push(selector);
    }
  }
  function visit(el: Element) {
    const id = el.getAttribute("id");
    if (id) {
      let hash = idSeed;
      for (let i = 0; i < id.length; i++) hash = step(hash, id.charCodeAt(i));
      look("#", hash, id, 0, id.length);
    }
    const text = el.getAttribute("class");
    if (text) {
      let hash = classSeed, from = 0;
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code > 32) hash = step(hash, code);
        else {
          look(".", hash, text, from, i);
          hash = classSeed;
          from = i + 1;
        }
      }
      look(".", hash, text, from, text.length);
    }
    const href = el.localName === "a" ? el.getAttribute("href") : null;
    if (href?.startsWith("http")) {
      const from = href.indexOf("//") + 2, to = href.indexOf("/", from);
      if (from > 5 && from < 9 && to > 0) {
        let hash = hostSeed;
        for (let i = from; i < to; i++) hash = step(hash, href.charCodeAt(i));
        look("@", hash, href, from, to);
      }
    }
    const root = shadowOf(el);
    if (root && !roots.has(root)) enter(root);
  }
  /** Ads inside a component live in their own small tree, so follow that tree too. */
  function enter(root: ShadowRoot) {
    roots.add(root);
    entered(root);
    observer.observe(root, watched);
    queue.push(root);
  }
  function run() {
    timer = 0;
    const end = performance.now() + slice;
    for (let count = 1; ; count++) {
      if (at >= batch.length) {
        const root = queue.pop();
        if (!root) break;
        if (root instanceof Element) visit(root);
        batch = root.firstElementChild ? root.querySelectorAll("*") : [];
        at = 0;
        continue;
      }
      visit(batch[at++]);
      if (count % 64 === 0 && performance.now() > end) {
        later();
        break;
      }
    }
    if (hits.length) {
      found(hits);
      hits = [];
    }
  }
  function later() {
    // A hidden tab has no ads to hide yet. Work slowly there.
    timer ||= window.setTimeout(run, document.hidden ? 400 : 0);
  }
  function soon() {
    // Running now means a new ad is hidden before the browser paints it.
    if (timer) return;
    if (document.hidden) later();
    else run();
  }
  /** Look at the whole page. Wait longer between passes when the page is larger. */
  function everything() {
    if (passTimer) return;
    const pass = () => {
      passTimer = 0;
      queue.length = 0;
      queue.push(document.documentElement, ...roots);
      soon();
      passEnd = performance.now() + batch.length / 400;
    };
    const wait = passEnd - performance.now();
    if (wait > 0) passTimer = window.setTimeout(pass, wait);
    else pass();
  }

  const watched = { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "id", "href"] };
  const observer = new MutationObserver((records) => {
    if (records.length > burst) return everything();
    for (const r of records) {
      if (r.type === "attributes") {
        visit(r.target as Element);
        continue;
      }
      const added = r.addedNodes;
      for (let i = 0; i < added.length; i++)
        if (added[i].nodeType === 1) queue.push(added[i] as Element);
    }
    soon();
  });
  observer.observe(document, watched);
  if (document.documentElement) queue.push(document.documentElement);
  run();
  // Chrome does not report a new shadow tree, so look for late ones a few times.
  const sweep = () => {
    const all = document.getElementsByTagName("*");
    for (let i = 0; i < all.length; i++) {
      const root = shadowOf(all[i]);
      if (root && !roots.has(root)) enter(root);
    }
    if (queue.length) soon();
  };
  const sweeps = [600, 2000, 5000].map((ms) => window.setTimeout(sweep, ms));
  window.addEventListener("load", sweep, { once: true });
  return () => {
    observer.disconnect();
    clearTimeout(timer);
    clearTimeout(passTimer);
    sweeps.forEach(clearTimeout);
    window.removeEventListener("load", sweep);
  };
}
