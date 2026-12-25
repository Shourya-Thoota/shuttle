// Turn standard filter syntax into compact Chrome rules and a page-hiding index.
// The build uses this for the bundled lists. The extension uses it for list updates,
// added lists and My filters. It only makes data: no filter text ever runs as code.
import { resources, standInFor, steps, tier } from "./rules.js";
import { bitTable, bucketKey } from "./buckets.js";
import { parseProcedural } from "./procedural.js";

const typeNames = {
  script: "script", image: "image", stylesheet: "stylesheet", css: "stylesheet", object: "object",
  xmlhttprequest: "xmlhttprequest", xhr: "xmlhttprequest", subdocument: "sub_frame", sub_frame: "sub_frame", frame: "sub_frame",
  ping: "ping", beacon: "ping", websocket: "websocket", media: "media", font: "font", other: "other",
};
const everyType = [...new Set([...Object.values(typeNames), "csp_report", "webtransport", "webbundle"])];
const optionTail = /\$(~?[a-z\d][\w-]*(?:=[^,]*)?(?:,~?[a-z\d][\w-]*(?:=[^,]*)?)*)$/;
const hostOnly = /^\|\|([a-z0-9-]+(?:\.[a-z0-9-]+)+)\^$/;
const plainHost = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;
const pageOptions = { elemhide: "all", ehide: "all", generichide: "generic", ghide: "generic", specifichide: "specific", shide: "specific" };
const party = { "third-party": 1, "3p": 1, "first-party": 0, "1p": 0 };
const methods = new Set(["connect", "delete", "get", "head", "options", "patch", "post", "put"]);

/**
 * Read one network filter, or throw an Error that says what is wrong with it.
 * "regexOk" answers if Chrome accepts a pattern.
 */
export function readNetwork(line, regexOk = () => true) {
  const allow = line.startsWith("@@");
  let pattern = allow ? line.slice(2) : line;
  // A pattern such as /ads$/ ends in "/", so its "$" does not start the options.
  const tail = /^\/.+\/$/.test(pattern) ? null : optionTail.exec(pattern);
  const options = tail ? tail[1].split(",") : [];
  if (tail) pattern = pattern.slice(0, tail.index);
  else if (/[^$]\$~?[a-z][\w-]*=?,?$/.test(pattern) && /,$/.test(pattern)) throw Error("Remove the last comma.");
  const condition = {};
  const include = new Set(), exclude = new Set();
  let page = "", wholePage = false, popup = false, important = false, off = false, action, header;
  const hosts = (value, split = "|") => {
    const all = value.toLowerCase().split(split).map((x) => x.trim()).filter(Boolean);
    const from = all.filter((d) => plainHost.test(d)), not = all.filter((d) => d[0] === "~" && plainHost.test(d.slice(1))).map((d) => d.slice(1));
    if (!all.length) throw Error("Add at least one hostname after “=”.");
    // A site list that Chrome cannot read must not turn into a rule for every site.
    if (!from.length && all.some((d) => d[0] !== "~")) throw Error("The browser cannot use this site list. Write full hostnames.");
    return { from: from.sort(), not: not.sort() };
  };
  for (const option of options) {
    const no = option.startsWith("~");
    const [name] = (no ? option.slice(1) : option).split("=");
    const value = option.includes("=") ? option.slice(option.indexOf("=") + 1) : "";
    if (name in party) condition.domainType = !!party[name] !== no ? "thirdParty" : "firstParty";
    else if (name === "domain" || name === "from") {
      const { from, not } = hosts(value);
      if (from.length) condition.initiatorDomains = from;
      if (not.length) condition.excludedInitiatorDomains = not;
    } else if (name === "to") {
      const { from, not } = hosts(value);
      if (from.length) condition.requestDomains = from;
      if (not.length) condition.excludedRequestDomains = not;
    } else if (name === "denyallow") condition.excludedRequestDomains = hosts(value).from;
    else if (typeNames[name]) (no ? exclude : include).add(typeNames[name]);
    else if (name === "document" || name === "doc") wholePage = !no;
    else if (name === "all" && !no) popup = true;
    else if ((name === "popup" || name === "popunder") && !no) popup = true;
    else if (name === "match-case") condition.isUrlFilterCaseSensitive = true;
    else if (name === "important") important = true;
    else if (name === "badfilter") off = true;
    else if (name === "method" && !no && value.toLowerCase().split("|").every((x) => methods.has(x))) condition.requestMethods = value.toLowerCase().split("|");
    else if (pageOptions[name] && allow) page = pageOptions[name];
    else if (name === "removeparam" || name === "queryprune") {
      if (allow) throw Error("Write an exception for the address instead.");
      if (value && !/^[\w.~-]+$/.test(value)) throw Error("$removeparam needs one plain parameter name.");
      action = { type: "redirect", redirect: { transform: value ? { queryTransform: { removeParams: [value] } } : { query: "" } } };
      if (!include.size) for (const t of ["main_frame", "sub_frame", "xmlhttprequest"]) include.add(t);
    } else if (name === "csp" || name === "permissions") {
      if (allow) continue;
      if (!value) throw Error("Add a policy after “$" + name + "=”.");
      header = name === "csp" ? { header: "content-security-policy", operation: "append", value } : { header: "permissions-policy", operation: "append", value: value.replace(/\|/g, ", ") };
      action = { type: "modifyHeaders", responseHeaders: [header] };
    } else if (name === "redirect" || name === "rewrite") {
      if (allow) continue;
      const file = standInFor(value);
      if (!file) throw Error("Shuttle has no replacement named “" + value + "”.");
      action = { type: "redirect", redirect: { extensionPath: file } };
    } else throw Error("Unsupported option “$" + (no ? "~" : "") + name + "”.");
  }
  if (page) return { page, pattern, off };
  if (header && !include.size) for (const t of ["main_frame", "sub_frame"]) include.add(t);
  if (allow && wholePage) condition.resourceTypes = ["main_frame", "sub_frame"];
  else if (include.size || wholePage) condition.resourceTypes = [...include, ...(wholePage ? ["main_frame"] : [])].sort();
  else if (exclude.size) condition.resourceTypes = everyType.filter((t) => !exclude.has(t)).sort();

  const host = hostOnly.exec(pattern);
  if (host && !condition.requestDomains) condition.requestDomains = [host[1]];
  else if (pattern === "" || pattern === "*") {
    // "$websocket,domain=…" covers every address, so it needs a clear limit.
    if (!condition.initiatorDomains && !condition.requestDomains && !include.size && !popup) throw Error("Add an address, a type or $domain= to limit this filter.");
  } else if (/^\/.*\/$/.test(pattern) && /[\\[\](){}|^$+?*]/.test(pattern)) {
    const regex = pattern.slice(1, -1);
    if (/[^\x20-\x7e]/.test(regex) || !regexOk(regex)) throw Error("The browser cannot run this pattern.");
    condition.regexFilter = regex;
  } else {
    const url = pattern.replace(/^\*+(?!$)/, "").replace(/\*+$/, "");
    if (/[^\x21-\x7e]/.test(url)) throw Error("Use only plain ASCII characters in an address.");
    if (!/[^|^*]/.test(url)) throw Error("The pattern needs a hostname or path.");
    if (url.startsWith("||*")) throw Error("A || pattern cannot start with a wildcard. Use * instead.");
    if (/[^|]\|./.test(url)) throw Error("| anchors are only allowed at the start or the end.");
    condition.urlFilter = url;
  }
  return { allow, important, off, popup, wholePage, pattern, action: action || { type: allow ? (wholePage ? "allowAllRequests" : "allow") : "block" }, condition };
}

/** The same, for lists: null when Chrome cannot express the filter. */
export function parseNetwork(line, regexOk) {
  try {
    const f = readNetwork(line, regexOk);
    if (f.page) return { page: f.page, pattern: f.pattern };
    const { allow, action, condition } = f;
    return { allow, action, condition, ...(f.popup ? { popup: true } : {}), ...(f.important ? { important: true } : {}) };
  } catch {
    return null;
  }
}

const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
const without = (condition, ...keys) =>
  Object.fromEntries(Object.entries(condition).filter(([k]) => !keys.includes(k)));

/** Drop a host when a listed parent already covers it. */
export function pruneHosts(hosts, covered = new Set()) {
  const all = hosts instanceof Set ? hosts : new Set(hosts);
  return [...all]
    .filter((host) => {
      if (covered.has(host)) return false;
      for (let at = host.indexOf("."); at > 0; at = host.indexOf(".", at + 1)) {
        const parent = host.slice(at + 1);
        if (all.has(parent) || covered.has(parent)) return false;
      }
      return true;
    })
    .sort();
}

/**
 * Join rules that differ in one list only. Chrome then does one sorted lookup for
 * thousands of hosts, not one rule check per host.
 */
export function mergeRules(rules) {
  const groups = new Map(), patterns = new Map();
  for (const { action, priority, condition: raw } of rules) {
    let condition = raw;
    if (condition.resourceTypes?.length === resources.length && resources.every((t) => condition.resourceTypes.includes(t)))
      condition = without(condition, "resourceTypes");
    const host = hostOnly.exec(condition.urlFilter || "");
    if (host) condition = { ...without(condition, "urlFilter"), requestDomains: [host[1]] };
    if (condition.requestDomains && !condition.urlFilter && !condition.regexFilter) {
      const rest = without(condition, "requestDomains");
      const key = canonical([action, priority, rest]);
      if (!groups.has(key)) groups.set(key, { action, priority, rest, hosts: new Set() });
      for (const h of condition.requestDomains) groups.get(key).hosts.add(h);
    } else {
      const sites = condition.initiatorDomains;
      const key = canonical([action, priority, without(condition, "initiatorDomains"), !!sites]);
      const found = patterns.get(key);
      if (!found) patterns.set(key, { action, priority, condition: { ...condition, ...(sites ? { initiatorDomains: [...sites] } : {}) } });
      else if (sites) found.condition.initiatorDomains.push(...sites);
    }
  }
  const out = [];
  for (const group of groups.values()) {
    // An unrestricted group makes the same host redundant in every narrower group.
    const covered = new Set();
    for (const wide of groups.values())
      if (wide !== group && wide.priority === group.priority && canonical(wide.action) === canonical(group.action)) {
        const limits = Object.entries(wide.rest);
        if (limits.length < Object.keys(group.rest).length && limits.every(([k, v]) => canonical(v) === canonical(group.rest[k])))
          for (const h of wide.hosts) covered.add(h);
      }
    const hosts = pruneHosts(group.hosts, covered);
    if (hosts.length) out.push({ action: group.action, priority: group.priority, condition: { ...group.rest, requestDomains: hosts } });
  }
  const byType = new Map();
  for (const rule of patterns.values()) {
    if (rule.condition.initiatorDomains) rule.condition.initiatorDomains = pruneHosts(rule.condition.initiatorDomains);
    const types = rule.condition.resourceTypes;
    const key = canonical([rule.action, rule.priority, without(rule.condition, "resourceTypes"), !!types]);
    const found = byType.get(key);
    if (!found) byType.set(key, rule);
    else if (types) found.condition.resourceTypes = [...new Set([...found.condition.resourceTypes, ...types])].sort();
  }
  return [...out, ...byType.values()]
    .sort((a, b) => (b.condition.requestDomains?.length || 0) - (a.condition.requestDomains?.length || 0))
    .map((rule, i) => ({ id: i + 1, ...rule }));
}

const cosmeticLine = /^(?!\|\|)([^#\s]*)#(@?)([?$]?)#(.+)$/;

/** Compile the network part of one list. Exceptions are returned apart from blocks. */
export function compileNetwork(text, priority, regexOk) {
  const block = [], allow = [], pages = [], popups = [], whole = [], found = [];
  const cancelled = new Set(), step = steps(priority);
  let skipped = 0;
  for (const line of Array.isArray(text) ? text : text.split("\n")) {
    if (!line || cosmeticLine.test(line)) continue;
    let filter;
    try {
      filter = readNetwork(line, regexOk);
    } catch {
      skipped++;
      continue;
    }
    // "$badfilter" switches off the same filter without that option.
    const same = canonical([filter.allow, filter.page, filter.pattern, filter.action, filter.condition, !!filter.important, !!filter.popup]);
    if (filter.off) cancelled.add(same);
    else found.push([same, filter]);
  }
  for (const [same, f] of found) {
    if (cancelled.has(same)) continue;
    if (f.page) pages.push({ page: f.page, pattern: f.pattern });
    else {
      // "$document" names a whole page that is an ad. Close it when a site opens it.
      const popup = f.popup || (f.wholePage && !f.allow && f.action.type === "block");
      if (popup) popups.push(popupRule(f));
      if (popup && f.wholePage) whole.push(f.condition);
      // A pop-up filter covers the new tab only, unless it also names request types.
      const types = f.condition.resourceTypes?.filter((t) => f.allow || t !== "main_frame");
      if (popup && !types?.length) continue;
      if (types && !types.length) { skipped++; continue; }
      (f.allow ? allow : block).push({
        action: f.action,
        priority: f.action.type === "modifyHeaders" || f.action.redirect?.transform ? tier.change
          : f.allow ? step.allow : f.important ? step.important : f.action.type === "redirect" ? step.redirect : step.block,
        condition: types ? { ...f.condition, resourceTypes: types } : f.condition,
      });
    }
  }
  return { block, allow, pages, popups, whole, skipped };
}

/** Write an address filter as a pattern: "||" is a host start and "^" is a separator. */
function addressPattern(filter) {
  let body = filter, start = "", end = "";
  if (body.startsWith("||")) [start, body] = ["^[a-z-]+:\\/\\/(?:[^/?#]*\\.)?", body.slice(2)];
  else if (body.startsWith("|")) [start, body] = ["^", body.slice(1)];
  if (body.endsWith("|")) [end, body] = ["$", body.slice(0, -1)];
  return start + body.replace(/[.+?${}()|[\]\\/]/g, "\\$&").replace(/\*+/g, ".*").replace(/\^/g, "(?:[^\\w.%-]|$)") + end;
}
export const popupRule = ({ allow, condition: c }) => ({
  ...(allow ? { allow: 1 } : {}),
  ...(c.requestDomains ? (c.requestDomains.length > 1 ? { to: c.requestDomains } : { host: c.requestDomains[0] }) : {}),
  ...(c.requestDomains && !c.urlFilter && !c.regexFilter ? {} : { match: c.regexFilter || addressPattern(c.urlFilter || "") }),
  ...(c.isUrlFilterCaseSensitive ? { exact: 1 } : {}),
  ...(c.excludedRequestDomains ? { notTo: c.excludedRequestDomains } : {}),
  ...(c.domainType ? { party: c.domainType === "thirdParty" ? 3 : 1 } : {}),
  ...(c.initiatorDomains ? { from: c.initiatorDomains } : {}),
  ...(c.excludedInitiatorDomains ? { not: c.excludedInitiatorDomains } : {}),
});
/** Most pop-up filters are bare hosts, so keep those as a plain list. */
export function packPopups(rules) {
  const bare = (r) => (r.host || r.to) && Object.keys(r).length === 1;
  return { hosts: [...new Set(rules.filter(bare).flatMap((r) => r.to || [r.host]))].sort(), rules: rules.filter((r) => !bare(r)) };
}

const ident = /([.#])((?:\\.|[\w-])+)/g;
const unescape = (name) => name.replace(/\\(.)/g, "$1");

/** Pick a class or id that every match must have. Ignore text in brackets. */
export function tokenOf(selector) {
  if (/,/.test(selector)) return "";
  let flat = "", depth = 0, quote = "";
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "\\") {
      if (!depth) flat += c + (selector[i + 1] || "");
      i++;
    } else if (quote) {
      if (c === quote) quote = "";
    } else if (depth && (c === '"' || c === "'")) quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (!depth) flat += c;
  }
  // The last name is on or near the hidden element, so it is the most specific.
  return [...flat.matchAll(ident)].map((m) => m[1] + unescape(m[2])).pop() || "";
}

// Links to one exact host are found by that host, so they cost nothing elsewhere.
const linkHost = /^a?\[href\^?="https?:\/\/([a-z0-9.-]+)\/[^"]*"\](?: ?>? ?[a-z]+)?$/;

/**
 * Write one hiding filter for storage. "?" marks a filter that needs the page helper,
 * "$" marks "selector, tab, style", and anything else is a plain selector.
 */
export function pageValue(selector) {
  const parsed = parseProcedural(selector);
  if (!parsed) return "";
  if (!parsed.chains.length && parsed.action[0] === "hide") return parsed.css;
  if (!parsed.chains.length && parsed.action[0] === "style") return "$" + parsed.css + "\t" + parsed.action[1];
  return "?" + selector;
}

/** Put a filter for every site under the name that finds it. */
function file(selector, names, loose) {
  const host = linkHost.exec(selector)?.[1];
  const token = host ? "@" + host : tokenOf(selector);
  if (!token) loose.add(selector);
  else if (names.has(token)) names.get(token).add(selector);
  else names.set(token, new Set([selector]));
}
export function genericTable(selectors) {
  const names = new Map(), loose = new Set();
  for (const selector of selectors) file(selector, names, loose);
  return packGeneric(names, loose);
}

/** Compile hiding filters into a generic lookup and per-site entries. */
export function compileCosmetic(texts, pages = []) {
  const names = new Map(), loose = new Set();
  const sites = new Map();
  const add = (map, host, value) => {
    if (!map.has(host)) map.set(host, new Set());
    map.get(host).add(value);
  };
  let count = 0, skipped = 0;
  for (const text of texts)
    for (const line of Array.isArray(text) ? text : text.split("\n")) {
      const found = cosmeticLine.exec(line);
      if (!found) continue;
      const [, where, exception, kind, raw] = found;
      const hosts = where.toLowerCase().split(",").filter(Boolean);
      const on = hosts.filter((h) => h[0] !== "~"), off = hosts.filter((h) => h[0] === "~").map((h) => h.slice(1));
      // Page scripts ship with Shuttle only. ublock/scripts.mjs packs them. A list from the
      // internet can never add one, and Chrome gives nobody the text of a page ("^").
      if (raw.startsWith("+js(") || kind === "$" || raw[0] === "^") { skipped++; continue; }
      const value = pageValue(raw);
      if (!value || (!on.length && !exception && /^[?$]/.test(value))) { skipped++; continue; }
      count++;
      if (exception) {
        for (const h of on) add(sites, h, "@" + value);
        continue;
      }
      for (const h of off) add(sites, h, "@" + value);
      if (on.length) for (const h of on) add(sites, h, value);
      else file(value, names, loose);
    }
  // "@@||host^$generichide" switches off part of the hiding on that site.
  for (const { page, pattern } of pages) {
    const host = /^\|\|([a-z0-9.-]+\.[a-z0-9-]+)[\^/]?$/.exec(pattern)?.[1];
    if (host) add(sites, host, page === "generic" ? "!" : page === "all" ? "!!" : "!s");
  }
  const lines = (map) => Object.fromEntries([...map.keys()].sort().map((host) => [host, [...map.get(host)].sort().join("\n")]));
  return {
    generic: packGeneric(names, loose),
    sites: lines(sites),
    stats: { count, skipped, sites: sites.size, names: names.size, loose: loose.size },
  };
}
function packGeneric(names, loose) {
  const tokens = [...names.keys()].sort((a, b) => (a < b ? -1 : 1));
  // A plain name is its own selector, so do not write it twice.
  const line = (token) => {
    const list = [...names.get(token)];
    return list.length === 1 && list[0] === token ? token : [token, ...list].join("\t");
  };
  return { names: "\n" + tokens.map(line).join("\n") + "\n", bits: bitTable(tokens), loose: [...loose].join("\n") };
}

/** Join the entries of several lists into the small records that pages read. */
export function toBuckets(lists, prefix = "hide:") {
  const records = {};
  for (let i = 0; i < 256; i++) records[prefix + i.toString(16).padStart(2, "0")] = {};
  for (const sites of lists)
    for (const [host, lines] of Object.entries(sites)) {
      const record = records[bucketKey(host, prefix)];
      record[host] = Object.hasOwn(record, host) ? record[host] + "\n" + lines : lines;
    }
  return records;
}

/** Join generic lookups from several small lists into one. */
export function joinGeneric(generics) {
  const names = new Map(), loose = new Set();
  for (const g of generics) {
    for (const line of g.names.split("\n")) {
      if (!line) continue;
      const [token, ...list] = line.split("\t");
      if (!names.has(token)) names.set(token, new Set());
      for (const selector of list.length ? list : [token]) names.get(token).add(selector);
    }
    for (const line of g.loose.split("\n")) if (line) loose.add(line);
  }
  return packGeneric(names, loose);
}

// Lists by the uBlock Origin authors choose some filters with "!#if". These words are
// true here. They are the ones that the build uses for the packaged copies.
const facts = new Set(["ext_ublock", "ext_ubol", "env_chromium", "env_mv3", "adguard_ext_chromium", "adguard_ext_chromium_mv3", "adguard_ext_opera"]);
const words = /^(?:ext_(?:ublock|ubol|devbuild|abp)|env_(?:brave|chromium|edge|firefox|legacy|mobile|mv3|safari)|cap_\w+|false|adguard(?:_\w+)?)$/;
function holds(text) {
  const parts = text.replace(/^\((.*)\)$/, "$1").trim().split(/\s+(&&|\|\|)\s+/);
  let all;
  for (let i = 0; i < parts.length; i += 2) {
    const name = parts[i].replace(/^!/, "");
    if (!words.test(name)) return undefined;
    const now = facts.has(name) !== parts[i].startsWith("!");
    all = i === 0 ? now : parts[i - 1] === "&&" ? all && now : all || now;
  }
  return all;
}
/** Keep only the lines that are for this browser. An unknown condition changes nothing. */
export function chosen(text) {
  const open = [];
  return text.split(/\r?\n/).filter((line) => {
    const [, word, test] = /^!#(if|else|endif)\b(.*)/.exec(line) || [];
    if (word === "if") open.push(holds(test.trim()));
    else if (word === "else") { if (open.length && open.at(-1) !== undefined) open.push(!open.pop()); }
    else if (word === "endif") open.pop();
    else return !open.includes(false);
    return false;
  }).join("\n");
}

/** A hosts file or a plain list of names means "block these hosts". */
export function plainLines(text) {
  return [...new Set(text.split(/\r?\n/).map((raw) => {
    const line = raw.trim();
    const host = /^(?:(?:0\.0\.0\.0|127\.0\.0\.1|::1?)\s+)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:\s+#.*)?$/i.exec(line)?.[1].toLowerCase();
    return host && !/^[\d.]+$/.test(host) ? "||" + host + "^" : line;
  }))].filter((line) => line && !/^(?:!|\[Adblock|#\s|#$|(?:[\d.]+|[\da-f]*::[\da-f:]*)\s)/i.test(line));
}
