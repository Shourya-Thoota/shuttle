// Look at the page in small slices. A burst of changes becomes a short list of roots
// and one cursor. Work stops in a background tab and waits while the user scrolls.
const skipTags = new Set(["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "TEMPLATE", "SVG"]);

export function scanPage(
  selector: string,
  attrs: string[],
  inspect: (el: Element) => void,
  changed: (el: Element) => void,
) {
  const pending = new Set<Element>(), dirty = new Set<Element>();
  let list: ArrayLike<Element> = [], at = 0;
  let timer = 0, idle = 0, scrollingUntil = 0;

  function add(root: Element) {
    if (skipTags.has(root.tagName) || pending.has(document.documentElement)) return;
    for (const existing of pending) {
      if (existing.contains(root)) return;
      if (root.contains(existing)) pending.delete(existing);
    }
    // One look at the whole page is cheaper than many small ones.
    if (pending.size >= 32) {
      pending.clear();
      pending.add(document.documentElement);
    } else pending.add(root);
  }
  const waiting = () => dirty.size > 0 || pending.size > 0 || at < list.length;

  function flush(deadline?: IdleDeadline) {
    timer = idle = 0;
    if (document.hidden) return;
    const end = performance.now() + (deadline && !deadline.didTimeout ? Math.max(2, Math.min(8, deadline.timeRemaining())) : 5);
    while (waiting() && performance.now() < end) {
      const target = dirty.values().next().value;
      if (target) {
        dirty.delete(target);
        if (target.isConnected) changed(target);
      } else if (at < list.length) {
        const el = list[at++];
        if (el.isConnected && !skipTags.has(el.tagName)) inspect(el);
      } else {
        const root = pending.values().next().value!;
        pending.delete(root);
        if (!root.isConnected) continue;
        // Let the browser find the candidates. It is much faster than a walk here.
        list = root.querySelectorAll(selector);
        at = 0;
        if (root.matches(selector)) inspect(root);
      }
    }
    schedule();
  }
  function schedule() {
    if (timer || idle || !waiting()) return;
    const wait = scrollingUntil - performance.now();
    if (wait > 0) timer = window.setTimeout(() => ((timer = 0), schedule()), wait);
    else idle = window.requestIdleCallback(flush, { timeout: 120 });
  }

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      const target = r.target instanceof Element ? r.target : r.target.parentElement;
      // One batch often names the same parent many times. The set handles it once.
      if (target && !skipTags.has(target.tagName)) dirty.add(target);
      for (const n of r.addedNodes) if (n instanceof Element) add(n);
    }
    schedule();
  });
  const onScroll = () => {
    scrollingUntil = performance.now() + 80;
  };
  function pause() {
    observer.disconnect();
    clearTimeout(timer);
    cancelIdleCallback(idle);
    timer = idle = at = 0;
    pending.clear();
    dirty.clear();
    list = [];
  }
  function sync() {
    pause();
    if (document.hidden) return;
    observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: attrs });
    add(document.documentElement);
    schedule();
  }
  const events: [EventTarget, string, () => void][] = [
    [document, "visibilitychange", sync], [window, "pagehide", pause], [window, "pageshow", sync],
    [document, "freeze", pause], [document, "resume", sync], [window, "scroll", onScroll],
  ];
  for (const [on, name, run] of events) on.addEventListener(name, run, { passive: true });
  sync();
  return () => {
    for (const [on, name, run] of events) on.removeEventListener(name, run);
    pause();
  };
}
