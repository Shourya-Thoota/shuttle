// Filters that CSS alone cannot express, such as "the box around a label that says
// Sponsored". The build uses the parser to check lists, and pages use it to run them.
const ops = {
  "has-text": "text", contains: "text", "-abp-contains": "text",
  upward: "up", "nth-ancestor": "up", xpath: "xpath",
  "matches-css": "css", "matches-css-before": "css-before", "matches-css-after": "css-after",
  "matches-attr": "attr", "matches-path": "path", "matches-media": "media",
  "min-text-length": "long", others: "others", "watch-attr": "watch",
  // These run as plain CSS unless something inside them needs this file.
  has: "has", "-abp-has": "has", if: "has", not: "not", "if-not": "not", is: "is",
};
const actions = new Set(["style", "remove", "remove-attr", "remove-class"]);
const plain = new Set(["has", "not", "is"]);

/** Read ":name(argument)" at a position. Brackets may nest, and quotes may hold any text. */
function call(text, at) {
  const name = /^:([a-z][a-z-]*|-abp-[a-z]+)\(/.exec(text.slice(at, at + 24))?.[1];
  if (!name) return null;
  const from = at + name.length + 2;
  let depth = 1, quote = "", pattern = false;
  // A leading "/" starts a pattern, and brackets inside it can be uneven.
  if (/^(?:has-text|contains|-abp-contains|matches-path)$/.test(name) && text[from] === "/") {
    const end = /^\/(?:\\.|\[(?:\\.|[^\]])*\]|[^/\\[])+\/[a-z]*\)/.exec(text.slice(from));
    if (end) return { name, arg: end[0].slice(0, -1), end: from + end[0].length };
    pattern = true;
  }
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === "\\") i++;
    else if (quote) quote = c === quote ? "" : quote;
    else if (!pattern && (c === '"' || c === "'") && text.indexOf(c, i + 1) > 0) quote = c;
    else if (c === "(") depth++;
    else if (c === ")" && !--depth) return { name, arg: text.slice(from, i), end: i + 1 };
  }
  return null;
}
/** Split at commas outside brackets and quotes. */
export function splitSelector(selector) {
  const parts = [];
  let depth = 0, from = 0, quote = "";
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "\\") i++;
    else if (quote) quote = c === quote ? "" : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && !depth) {
      parts.push(selector.slice(from, i).trim());
      from = i + 1;
    }
  }
  return [...parts, selector.slice(from).trim()].filter(Boolean);
}
/** An open bracket or quote would swallow the style rules that follow it. */
function closed(css) {
  const open = [];
  let quote = "";
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "\\") i++;
    else if (quote) quote = c === quote ? "" : quote;
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") open.push(c);
    else if (c === ")" || c === "]") { if (open.pop() !== (c === ")" ? "(" : "[")) return false; }
    else if (c === "{" || c === "}" || (c === "/" && css[i + 1] === "*")) return false;
  }
  return !quote && !open.length;
}
const unquote = (x) => /^(["'])(.*)\1$/.exec(x)?.[2] ?? x;
const safeStyle = (x) => x.length < 600 && !/[{}\\<>@]|url\(|image-set|expression|\/\*/i.test(x) && /^\s*[a-z-]+\s*:/i.test(x);
const safeName = (x) => /^[\w:-]{1,80}(?:\|[\w:-]{1,80})*$/.test(x);

function chain(text) {
  let css = "", steps = [], held = "", quote = "", depth = 0;
  const flush = () => {
    if (!held) return;
    if (steps.length) steps.push(["then", held]);
    else css += held;
    held = "";
  };
  for (let i = 0; i < text.length; ) {
    const c = text[i];
    if (c === "\\") { held += text.slice(i, i + 2); i += 2; continue; }
    if (quote) { if (c === quote) quote = ""; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === "[") depth++;
    else if (c === "]") depth--;
    else if (c === ":" && !depth) {
      const found = call(text, i);
      const op = found && ops[found.name];
      if (found && actions.has(found.name)) return null;
      if (op) {
        if (plain.has(op)) {
          const inner = splitSelector(found.arg).map(chain);
          if (inner.some((x) => !x)) return null;
          if (inner.every((x) => !x.steps.length)) held += ":" + op + "(" + found.arg.trim() + ")";
          else { flush(); steps.push([op, inner]); }
        } else {
          flush();
          const arg = found.arg.trim();
          if (op === "long" && !/^\d+$/.test(arg)) return null;
          if (!arg && op !== "others") return null;
          steps.push([op, op === "text" || op === "path" ? unquote(arg) : arg]);
        }
        i = found.end;
        continue;
      }
      // Another blocker's operator would silently match too much.
      if (found && /^(?:-abp|matches|if|watch|nth-anc|xpath|shadow)/.test(found.name)) return null;
    }
    held += c;
    i++;
  }
  flush();
  if (![css, ...steps.flatMap(([op, x]) => (op === "then" ? [x] : []))].every(closed)) return null;
  return { css: css.trim(), steps };
}

/**
 * Parse one filter body. Returns null when Shuttle cannot run it safely.
 * "css" is a plain selector when "chains" is empty.
 */
export function parseProcedural(selector) {
  let body = selector.trim(), action = ["hide", ""];
  const last = /:(style|remove|remove-attr|remove-class)\(/g;
  for (let m; (m = last.exec(body)); ) {
    const found = call(body, m.index);
    if (!found || found.end !== body.length) return null;
    const arg = unquote(found.arg.trim());
    if (found.name === "style" ? !safeStyle(arg) : found.name === "remove" ? arg : !safeName(arg)) return null;
    action = [found.name, arg];
    body = body.slice(0, m.index).trim();
    break;
  }
  if (!body) return null;
  const chains = splitSelector(body).map(chain);
  if (!chains.length || chains.some((x) => !x || (!x.css && !x.steps.length))) return null;
  const simple = chains.every((x) => !x.steps.length);
  return { action, css: simple ? chains.map((x) => x.css).join(", ") : "", chains: simple ? [] : chains };
}

/** Turn "/text/i" into a pattern test, and any other value into a plain search. */
function matcher(value, whole = false) {
  const regex = /^\/(.+)\/([imsu]*)$/s.exec(value);
  if (regex)
    try {
      const pattern = new RegExp(regex[1], regex[2]);
      return (text) => pattern.test(text);
    } catch {
      return () => false;
    }
  return whole ? (text) => text === value : (text) => text.includes(value);
}

function step([op, arg], nodes) {
  const keep = (test) => nodes.filter(test);
  switch (op) {
    case "text": {
      const test = matcher(arg);
      return keep((el) => test(el.textContent || ""));
    }
    case "long": return keep((el) => (el.textContent || "").length >= +arg);
    case "up": {
      const count = /^\d+$/.test(arg) ? +arg : 0;
      return nodes.map((el) => {
        if (!count) return el.parentElement?.closest(arg);
        let up = el;
        for (let i = 0; i < count && up; i++) up = up.parentElement;
        return up;
      }).filter((el) => el && el !== document.documentElement);
    }
    case "css": case "css-before": case "css-after": {
      const [, name, value] = /^([\w-]+)\s*:\s*(.+)$/.exec(arg) || [];
      if (!name) return [];
      const test = matcher(value, true), pseudo = op === "css" ? null : op.slice(3).replace(/^-/, "::");
      return keep((el) => test(getComputedStyle(el, pseudo).getPropertyValue(name)));
    }
    case "attr": {
      const [, name, value] = /^(\/.+?\/|[^=]+?)(?:=(.+))?$/.exec(arg.replace(/"/g, "")) || [];
      if (!name) return [];
      const named = matcher(name, true), test = value === undefined ? () => true : matcher(value, true);
      return keep((el) => el.getAttributeNames().some((x) => named(x) && test(el.getAttribute(x) || "")));
    }
    case "path": return matcher(arg)(location.pathname + location.search) ? nodes : [];
    case "media": return matchMedia(arg).matches ? nodes : [];
    case "watch": return nodes;
    case "xpath":
      return nodes.flatMap((el) => {
        const found = document.evaluate(arg, el, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
        return Array.from({ length: found.snapshotLength }, (_, i) => found.snapshotItem(i)).filter((x) => x?.nodeType === 1);
      });
    case "others": {
      const kept = new Set();
      for (const el of nodes) for (let up = el; up; up = up.parentElement) kept.add(up);
      const out = [];
      for (const el of kept)
        if (!nodes.includes(el)) for (const child of el.children) if (!kept.has(child) && !/^(?:HEAD|SCRIPT|STYLE)$/.test(child.tagName)) out.push(child);
      return out;
    }
    case "has": return keep((el) => arg.some((x) => find(x, el).length));
    case "not": return keep((el) => !arg.some((x) => (x.css && !x.steps.length ? el.matches(x.css) : own(x, el))));
    case "is": return keep((el) => arg.some((x) => own(x, el)));
    case "then":
      return nodes.flatMap((el) => {
        if (/^\s*[+~]/.test(arg)) {
          const at = Array.prototype.indexOf.call(el.parentElement?.children || [], el) + 1;
          return at ? [...el.parentElement.querySelectorAll(":scope > :nth-child(" + at + ")" + arg)] : [];
        }
        return /^[\s>]/.test(arg) ? [...el.querySelectorAll(":scope" + arg)] : el.matches(arg) ? [el] : [];
      });
  }
  return [];
}
/** Does this element itself pass the chain? */
const own = (x, el) => (!x.css || el.matches(x.css)) && x.steps.reduce((nodes, s) => (nodes.length ? step(s, nodes) : nodes), [el]).length > 0;
/** Elements that pass one chain, in the document or under one element. */
export function find({ css, steps }, root = document) {
  let nodes = css
    ? [...root.querySelectorAll(root === document ? css : ":scope " + css)]
    : [root === document ? document.documentElement : root];
  for (const s of steps) {
    if (!nodes.length) break;
    nodes = step(s, nodes);
  }
  return nodes.length > 1 ? [...new Set(nodes)] : nodes;
}
/** Styles and attributes can change a match without a new element. */
export const needsAttributes = ({ chains }) =>
  chains.some((x) => x.steps.some(([op, arg]) => /^(?:css|attr|watch)/.test(op) || (Array.isArray(arg) && needsAttributes({ chains: arg }))));
