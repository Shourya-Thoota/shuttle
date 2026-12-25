// Filter parser for Shuttle's "My filters" editor. Network filters become Chrome
// rules. Hiding filters become page CSS. Nothing here runs code from the text.
import { pageValue, popupRule, readNetwork } from "./compile";
import { tier } from "./rules";

export const MAX_FILTER_TEXT = 100_000;
export const MAX_NETWORK_FILTERS = 3000;
const MAX_COSMETIC_FILTERS = 3000;
const MAX_LINE = 2000;
const MAX_SELECTOR = 1000;

type Rule = chrome.declarativeNetRequest.Rule;
type NetworkFilter = {
  line: number;
  allow: boolean;
  important: boolean;
  /** Set when the filter also names a new tab, with the matching data for it. */
  popup?: PopupRule;
  /** False when the filter is about new tabs only. */
  request: boolean;
  action: Rule["action"];
  condition: Rule["condition"];
};
export type PopupRule = {
  allow?: 1;
  /** The new tab: one host, any of several hosts, or an address pattern. */
  host?: string; to?: string[]; notTo?: string[]; match?: string; exact?: 1;
  party?: 1 | 3;
  /** The page that opens the tab. */
  from?: string[]; not?: string[];
};
/** The selector starts with "?" or "$" when it needs the page helper. See compile.js. */
export type CosmeticEntry = { include: string[]; exclude: string[]; selector: string };
type FilterProblem = { line: number; text: string; error: string };
type ParsedFilters = {
  network: NetworkFilter[];
  cosmetic: CosmeticEntry[];
  cosmeticExceptions: CosmeticEntry[];
  problems: FilterProblem[];
};

const label = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const hostPattern = new RegExp("^(?:\\*|" + label + "(?:\\." + label + ")*(?:\\.\\*)?)$");
const validFilterHost = (value: string) => hostPattern.test(value);

function cosmeticHosts(value: string) {
  const include: string[] = [], exclude: string[] = [];
  for (const raw of value ? value.split(",").map((x) => x.trim()).filter(Boolean) : ["*"]) {
    const negated = raw.startsWith("~"), host = (negated ? raw.slice(1) : raw).toLowerCase();
    if (!validFilterHost(host)) throw Error("Invalid hostname “" + host + "”.");
    (negated ? exclude : include).push(host);
  }
  if (!include.length && !exclude.length) throw Error("Add a hostname or * before ##.");
  return { include: include.length ? include : ["*"], exclude };
}
function hidingValue(selector: string) {
  if (!selector) throw Error("Add a CSS selector after ##.");
  if (selector.length > MAX_SELECTOR) throw Error("The selector is longer than 1,000 characters.");
  if (/^\+js\(/i.test(selector)) throw Error("Page-script filters come with the built-in lists only.");
  if (/[{}\r\n]/.test(selector)) throw Error("Selectors cannot contain braces or new lines.");
  if (selector.startsWith("@")) throw Error("Start the selector with an element, class or ID.");
  const value = pageValue(selector);
  if (!value) throw Error("Shuttle does not know this selector. Check the brackets and the operator name.");
  return value;
}

export function parseFilters(input: string): ParsedFilters {
  const parsed: ParsedFilters = { network: [], cosmetic: [], cosmeticExceptions: [], problems: [] };
  if (typeof input !== "string" || !input.trim()) return parsed;
  let cosmeticCount = 0;
  const cancelled = new Set<string>(), same = new Map<NetworkFilter, string>();
  input.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1, text = raw.trim();
    if (!text || text.startsWith("!") || /^\[.*\]$/.test(text)) return;
    const fail = (error: string) => parsed.problems.push({ line, text: text.length > 80 ? text.slice(0, 80) + "…" : text, error });
    if (text.length > MAX_LINE) return void fail("This line is longer than 2,000 characters.");
    try {
      if (/#(?:@?\$\??|@?%|\^)#/.test(text)) throw Error("Use ## to hide, #?# for extra operators or #@# for exceptions.");
      const mark = /#@?\??#/.exec(text);
      if (mark && !text.startsWith("||")) {
        const entry = { ...cosmeticHosts(text.slice(0, mark.index).trim()), selector: hidingValue(text.slice(mark.index + mark[0].length).trim()) };
        if (cosmeticCount++ >= MAX_COSMETIC_FILTERS) throw Error("Only the first " + MAX_COSMETIC_FILTERS + " hiding filters are used.");
        (mark[0].includes("@") ? parsed.cosmeticExceptions : parsed.cosmetic).push(entry);
        return;
      }
      if (parsed.network.length >= MAX_NETWORK_FILTERS) throw Error("Only the first " + MAX_NETWORK_FILTERS + " network filters are used.");
      const f = readNetwork(text);
      if (f.page) throw Error("Use #@# to stop hiding on a site, or set the site to Low in Site Rules.");
      const key = JSON.stringify([f.allow, f.pattern, f.action, f.condition]);
      if (f.off) return void cancelled.add(key);
      const filter: NetworkFilter = {
        line,
        allow: f.allow,
        important: !!f.important,
        ...(f.popup ? { popup: popupRule(f as never) as PopupRule } : {}),
        request: !f.popup || !!f.condition.resourceTypes?.length || /\$(?:.*,)?all(?:,|$)/.test(text),
        action: f.action as Rule["action"],
        condition: f.condition as Rule["condition"],
      };
      same.set(filter, key);
      parsed.network.push(filter);
    } catch (error) {
      fail((error as Error).message);
    }
  });
  if (cancelled.size) parsed.network = parsed.network.filter((f) => !cancelled.has(same.get(f)!));
  return parsed;
}

const named = (item: string, host: string) => {
  if (item === "*" || host === item || host.endsWith("." + item)) return true;
  if (!item.endsWith(".*")) return false;
  // "brand.*" covers brand.com and brand.co.uk, with any subdomain.
  const labels = host.split("."), name = item.slice(0, -2);
  return [1, 2].some((n) => labels.length > n && ("." + labels.slice(0, -n).join(".")).endsWith("." + name));
};
export function cosmeticFor(host: string, cosmetic: CosmeticEntry[], exceptions: CosmeticEntry[] = []) {
  const applies = (entry: CosmeticEntry) =>
    entry.include.some((x) => named(x, host)) && !entry.exclude.some((x) => named(x, host));
  const allowed = new Set(exceptions.filter(applies).map((entry) => entry.selector));
  return [...new Set(cosmetic.filter(applies).map((entry) => entry.selector).filter((x) => !allowed.has(x)))];
}
export const cosmeticExceptionsFor = (host: string, exceptions: CosmeticEntry[]) =>
  new Set(cosmeticFor(host, exceptions, []));

/** User filters beat every list. "$important" beats the user's own exceptions too. */
export const toDynamicRules = (input: string, base = 70_000): Rule[] =>
  parseFilters(input).network.filter((f) => f.request).map((f, i) => ({
    id: base + i,
    priority: f.allow ? tier.myAllow : f.important ? tier.myImportant : f.action.type === "redirect" ? tier.myRedirect : tier.myBlock,
    action: f.action,
    condition: f.condition,
  }));
