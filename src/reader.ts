import { Readability } from "@mozilla/readability";
import { defaults, fonts, type Appearance } from "./appearance";

let prefs = defaults;
let pageSheet: CSSStyleSheet | undefined;
let reader: HTMLDialogElement | undefined;
let revision = 0;

// Rebuild only inert article elements. Never copy page HTML, handlers or styles.
const allowed = new Set(
  "article section div p h1 h2 h3 h4 h5 h6 a em strong i b u s small sub sup ul ol li blockquote pre code br hr img figure figcaption table thead tbody tr th td dl dt dd time mark".split(
    " ",
  ),
);
function copyArticle(node: Node, parent: Node) {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(child.textContent || ""));
      continue;
    }
    if (!(child instanceof Element)) continue;
    const tag = child.localName;
    if (
      /^(script|style|nav|aside|form|button|iframe|template|svg|object|footer)$/.test(
        tag,
      )
    )
      continue;
    if (!allowed.has(tag)) {
      copyArticle(child, parent);
      continue;
    }
    const el = document.createElement(tag);
    if (tag === "a" || tag === "img") {
      const attr = tag === "a" ? "href" : "src";
      const value = child.getAttribute(attr);
      if (value && /^https?:\/\//i.test(value)) el.setAttribute(attr, value);
      if (tag === "img") {
        if (!el.hasAttribute("src")) continue;
        el.setAttribute("alt", child.getAttribute("alt") || "");
        el.setAttribute("loading", "lazy");
        el.setAttribute("referrerpolicy", "no-referrer");
      }
    }
    copyArticle(child, el);
    parent.appendChild(el);
  }
}
function styleReader() {
  if (!reader) return;
  reader.style.colorScheme =
    prefs.theme === "Auto" ? "light dark" : prefs.theme.toLowerCase();
  reader.style.fontFamily = fonts[prefs.font] || "Georgia, serif";
  reader.style.fontSize = (20 * prefs.size) / 100 + "px";
}
function openReader() {
  if (reader) return;
  const clone = document.cloneNode(true) as Document;
  clone
    .querySelectorAll(
      "nav,aside,form,dialog,[hidden],[aria-hidden=true],footer",
    )
    .forEach((el) => el.remove());
  const article = new Readability(clone, {
    serializer: (node) => node,
    charThreshold: 160,
    maxElemsToParse: 60000,
  }).parse();
  if (!article?.content || (article.length ?? 0) < 160)
    throw Error("No article found. Try opening a story or blog post.");
  const host = document.createElement("div");
  host.style.setProperty("all", "initial", "important");
  const shadow = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
 dialog{box-sizing:border-box;margin:0;border:0;padding:0;width:100%;height:100%;max-width:none;max-height:none;overflow:auto;overscroll-behavior:contain;background:light-dark(#faf9f6,#17191c);color:light-dark(#242527,#ebebeb);line-height:1.68;text-align:start;overflow-wrap:anywhere}
 header{position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;gap:12px;background:inherit;padding:12px 5%;border-bottom:1px solid #8884;font:14px system-ui}
 button{font:inherit;color:inherit;border:1px solid #8888;border-radius:9px;background:transparent;padding:7px 12px;cursor:pointer;flex:none}
 main{width:min(90%,65ch);margin:2em auto 6em}
 h1,h2,h3,h4{line-height:1.2;text-wrap:balance}h1{font-size:2em;letter-spacing:-.035em;margin-bottom:.4em}
 small,figcaption{font: .8em/1.5 system-ui;opacity:.78}
 img{max-width:100%;height:auto;display:block;margin:1em auto}figure{margin:1em 0}
 a{color:light-dark(#174fae,#91c4ff)}pre,table{display:block;overflow:auto}blockquote{margin:1em 0;border-inline-start:3px solid #8888;padding-inline-start:1em}
 `);
  shadow.adoptedStyleSheets = [sheet];
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "Reader Mode");
  const bar = document.createElement("header");
  const exit = document.createElement("button");
  exit.textContent = "Exit Reader";
  exit.onclick = closeReader;
  dialog.oncancel = (e) => {
    e.preventDefault();
    closeReader();
  };
  bar.append(location.hostname, exit);
  const main = document.createElement("main");
  main.dir = article.dir === "rtl" ? "rtl" : "auto";
  const heading = document.createElement("h1"),
    meta = document.createElement("small");
  heading.textContent = article.title || document.title;
  meta.textContent = [
    article.byline,
    Math.max(
      1,
      Math.ceil((article.textContent || "").split(/\s+/).length / 225),
    ) + " min read",
  ]
    .filter(Boolean)
    .join(" · ");
  main.append(heading, meta);
  copyArticle(article.content, main);
  dialog.append(bar, main);
  shadow.append(dialog);
  document.documentElement.append(host);
  dialog.onclose = () => {
    host.remove();
    if (reader === dialog) reader = undefined;
  };
  reader = dialog;
  styleReader();
  try {
    dialog.showModal();
  } catch (error) {
    closeReader();
    throw error;
  }
}
// Keep a single reversible sheet. No element walk, computed-style reads,
// mutation observer or page attributes are needed, even for infinite feeds.
function paint(next: Appearance) {
  if (
    prefs.theme === next.theme &&
    prefs.font === next.font &&
    prefs.size === next.size
  )
    return;
  prefs = next;
  styleReader();
  const dark = next.theme === "Dark";
  const bg = dark ? "#17191c" : "#fff",
    fg = dark ? "#e8ebef" : "#18202a";
  const css = [
    next.theme === "Auto"
      ? ""
      : `
      :root{color-scheme:${dark ? "dark" : "light"}!important}
      :root,body,main,article,section,nav,aside,header,footer,dialog,table,td,th,[role="main"],[role="dialog"],input,textarea,select,button {
        background-color:${bg}!important;color:${fg}!important
      }
      body :is(p,li,dd,dt,h1,h2,h3,h4,h5,h6,label,blockquote,figcaption,pre,code):not([style*="background"]) {color:${fg}!important;background-color:${bg}!important}
      body a:any-link,body a:any-link * {color:${dark ? "#a5d9ff" : "#174fae"}!important;background-color:${bg}!important}
      :is(input,textarea,select,button) {border-color:${dark ? "#8795a6" : "#627287"}!important}
    `,
    next.font === "Original"
      ? ""
      : `body,body :is(p,li,div,span,h1,h2,h3,h4,h5,h6,blockquote,a,td,button,input,textarea):not([class*="icon" i],[aria-hidden=true]){font-family:${fonts[next.font]}!important}`,
    next.size === 100
      ? ""
      : `:root{font-size:${next.size}%!important}body{font-size:1rem!important}body :is(p,blockquote,figcaption,dd,td,li):not(li li){font-size:1rem!important;line-height:1.55!important}`,
  ].join("\n");
  if (!css.trim()) {
    if (pageSheet)
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (s) => s !== pageSheet,
      );
    pageSheet = undefined;
    return;
  }
  pageSheet ??= new CSSStyleSheet();
  pageSheet.replaceSync(css);
  if (!document.adoptedStyleSheets.includes(pageSheet))
    document.adoptedStyleSheets.push(pageSheet);
}
function closeReader() {
  const current = reader;
  reader = undefined;
  if (!current) return;
  const root = current.getRootNode();
  current.close();
  if (root instanceof ShadowRoot) root.host.remove();
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id || m.kind !== "page-appearance") return;
  try {
    if (m.prefs) {
      revision++;
      paint(m.prefs);
      if (!m.preview) {
        void chrome.runtime
          .sendMessage({ kind: "save-appearance", prefs })
          .then((saved) =>
            reply(
              saved?.prefs
                ? { prefs: saved.prefs, reader: !!reader?.open }
                : { error: "Could not save. Reload the page and retry." },
            ),
          )
          .catch(() => reply({ error: "Reload the page and try again." }));
        if (m.reader === false) closeReader();
        return true;
      }
    }
    if (m.reader === true) openReader();
    if (m.reader === false) {
      closeReader();
    }
    reply({ prefs, reader: !!reader?.open });
  } catch {
    reply({
      error:
        "No readable article found. Open a story or blog post and try again.",
    });
  }
});
void chrome.runtime
  .sendMessage({ kind: "read-appearance" })
  .then((value) => {
    if (!value?.prefs || revision) return;
    const restore = () => {
      if (!revision) paint(value.prefs);
    };
    if (document.documentElement) restore();
    else document.addEventListener("DOMContentLoaded", restore, { once: true });
  })
  .catch(() => {});
window.addEventListener("pagehide", closeReader);
