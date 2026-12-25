/*******************************************************************************

    Part of Shuttle. Runs the filter list compiler of uBlock Origin at build time.
    Copyright (C) 2026 Vibhav Thoota, VibhavGPT

    Adapted from platform/mv3/make-rulesets.js of uBlock Origin
    Copyright (C) 2022-present Raymond Hill
    Home: https://github.com/gorhill/uBlock

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see {http://www.gnu.org/licenses/}.

*/

import "./lib/regexanalyzer/regex.js";
import { dnrRulesetFromRawLists } from "./js/static-dnr-filtering.js";
import { expandRemoveparamsRule, minimizeRuleset } from "./js/ubo-parser.js";
import redirectResources from "./js/redirect-resources.js";

// What the lists may assume about the browser. uBO Lite for Chrome uses the same words.
export const environment = ["chromium", "native_css_has", "mv3", "ublock", "ubol"];
const secret = "shuttle";

const extensionPaths = [];
for (const [name, details] of redirectResources) {
  if (name === "click2load.html") continue; // It belongs to the uBlock Origin interface.
  for (const alias of [name, ...[details.alias ?? []].flat()]) extensionPaths.push([alias, "/web_accessible_resources/" + name]);
}

/**
 * Chrome has no "brand.*" for a site list, and uBO Lite drops those names. Write the
 * usual endings out instead, so the filter also works on them.
 */
function withEndings(line, endings) {
  const at = line.lastIndexOf("$");
  if (at < 0 || !line.includes(".*", at) || /#@?[$?]?#/.test(line)) return line;
  return line.slice(0, at) + line.slice(at).replace(/([$,](?:domain|from|to)=)([^,]+)/g, (_, name, list) =>
    name + list.split("|").flatMap((x) => (/^~?[\w.-]+\.\*$/.test(x) ? endings.map((end) => x.slice(0, -1) + end) : [x])).join("|"));
}
/**
 * "||site.com/api?$xhr,1p,replace=/a/b/" edits an answer of the site to its own page.
 * Chrome lets no extension do that, but a scriptlet can make the same edit in the page.
 */
const asEdit = (line) =>
  line.replace(/^\|\|([a-z\d.-]+)(\/[^$*^|]+)\$xhr,1p,replace=(\/(?:[^\/\\,]|\\.)+\/)([^\/,']*)\/$/, (_, site, path, from, to) =>
    ["trusted-replace-fetch-response", "trusted-replace-xhr-response"]
      .map((name) => `${site}##+js(${name}, ${from}, '${to}', /${path.replace(/[.+?^${}()|[\]\\/]/g, "\\$&")}/)`).join("\n"));
/** Two forms that other blockers write differently for the same page script. */
const asScript = (line) =>
  asEdit(line).replace(/^([^#\s]+)##\^script:has-text\((.+)\)$/, (_, sites, text) => sites + "##+js(rmnt, script, " + text.replace(/,/g, "\\,") + ")")
    .replace(/^([^#\s]+)#\$#(abort-on-property-(?:read|write)|cookie-remover) ([\w.$]+)$/, "$1##+js($2, $3)");

const prepare = ({ id, text, trusted }, endings) => {
  const lines = text.split("\n").map((line) => asScript(withEndings(line, endings))).join("\n");
  return { name: id, text: trusted ? `!#trusted on ${secret}\n${lines}\n!#trusted off ${secret}\n` : lines };
};

const isHostPattern = /^\|\|[^*^/]+\^$/;
/** Filters that stop a whole page, not only the parts of one. */
function stopsPages({ action, condition: c }) {
  if (action.type !== "block" || !c) return false;
  if (c.domainType || c.excludedResourceTypes || c.requestMethods || c.excludedRequestMethods || c.responseHeaders || c.requestHeaders ||
    c.excludedResponseHeaders || c.initiatorDomains || c.excludedInitiatorDomains) return false;
  if (c.resourceTypes) return c.resourceTypes.includes("main_frame");
  if (c.requestDomains) return c.urlFilter === undefined && c.regexFilter === undefined;
  return isHostPattern.test(c.urlFilter);
}
/** Split the rules into requests, whole pages and new tabs. */
function split(rules) {
  const requests = [], pages = [], tabs = [];
  for (const rule of rules) {
    if (rule._error || !/^(?:allow|block|redirect|modifyHeaders|allowAllRequests)$/.test(rule.action?.type)) continue;
    const c = (rule.condition ??= {});
    if (c.excludedResourceTypes) {
      c.excludedResourceTypes = c.excludedResourceTypes.filter((x) => x !== "popup");
      if (!c.excludedResourceTypes.length) c.excludedResourceTypes = undefined;
    }
    const whole = stopsPages(rule), popup = !!c.resourceTypes?.includes("popup");
    const alone = () => ({ ...rule, condition: { ...structuredClone(c), resourceTypes: undefined } });
    if (whole) pages.push(alone());
    if (popup) tabs.push(alone());
    const types = c.resourceTypes?.filter((x) => x !== "popup" && !(whole && x === "main_frame"));
    if (types && !types.length) continue;
    if (types) c.resourceTypes = types;
    requests.push(rule);
  }
  return { requests, pages, tabs };
}

/** Keep a host only when no listed parent already covers it. */
function pruned(hosts) {
  const all = new Set(hosts);
  return [...all].filter((host) => {
    for (let at = host.indexOf("."); at > 0; at = host.indexOf(".", at + 1)) if (all.has(host.slice(at + 1))) return false;
    return true;
  }).sort();
}
const listKeys = ["requestDomains", "excludedRequestDomains", "initiatorDomains", "excludedInitiatorDomains", "topDomains", "excludedTopDomains"];
/** Drop notes and empty values, and write every rule in one fixed order. */
function clean({ action, priority, condition }) {
  const plain = (value) => {
    if (Array.isArray(value)) return typeof value[0] === "string" ? [...new Set(value)].sort() : value.map(plain);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.keys(value).filter((k) => !k.startsWith("_") && value[k] !== undefined).sort().map((k) => [k, plain(value[k])]));
  };
  return { action: plain(action), priority: priority ?? 1, condition: plain(condition) };
}
/** Merge what can be merged, and leave out expressions that Chrome refuses. */
function finish(rules, regexOk, refused) {
  for (const { condition: c } of rules) if (c.requestDomains) c.requestDomains = pruned(c.requestDomains);
  const plain = rules.filter((r) => r.condition.regexFilter === undefined), regex = [];
  for (const rule of rules) {
    if (rule.condition.regexFilter === undefined) continue;
    if (regexOk(rule.condition.regexFilter)) regex.push(rule);
    else refused.add(rule.condition.regexFilter);
  }
  for (const rule of [...plain]) if (rule.action.redirect?.transform?.queryTransform?.removeParams) expandRemoveparamsRule(rule, plain);
  // Sort by size, so the output is the same for the same lists.
  const size = ({ condition: c }) => listKeys.reduce((n, k) => n + (c[k]?.length || 0), 0);
  return [...minimizeRuleset(plain), ...minimizeRuleset(regex)].map(clean).sort((a, b) => size(b) - size(a));
}

/** Every selector goes to its sites. The value has the form that src/page.ts reads. */
function hiding(found) {
  const sites = [], generic = [];
  for (const { selector } of found.genericCosmeticFilters || []) generic.push(selector);
  const withdrawn = new Set((found.genericCosmeticExceptions || []).map((x) => x.selector));
  let count = generic.length;
  for (const [selector, details] of found.specificCosmetic || []) {
    if (details.rejected) continue;
    let value = selector;
    if (selector[0] === "{") {
      const { tasks, action, selector: css } = JSON.parse(selector);
      value = !tasks && action?.[0] === "style" ? "$" + css + "\t" + action[1] : "?" + selector;
    }
    if (/\n/.test(value)) continue;
    for (const host of details.matches || []) sites.push([host, value]);
    for (const host of details.excludeMatches || []) sites.push([host, "@" + value]);
    count++;
  }
  return { count, sites, generic: generic.filter((x) => !withdrawn.has(x)) };
}

/**
 * Compile sets of lists. A set is one rule set in Chrome, and "core" sets can switch off
 * each other's filters with $badfilter. "regexOk" answers if Chrome accepts a pattern.
 */
export async function compileSets(sets, { endings, regexOk }) {
  const options = { env: environment, extensionPaths, secret };
  const run = (set, networkBad) => dnrRulesetFromRawLists(set.lists.map((x) => prepare(x, endings)), { ...options, networkBad });
  // Read the core lists once to learn every $badfilter, because a later list can name
  // a filter of an earlier one.
  let bad;
  for (const set of sets) if (set.core) bad = (await run(set, bad)).networkBad;
  const refused = new Set(), out = [];
  for (const set of sets) {
    const found = await run(set, bad);
    const { requests, pages, tabs } = split(found.network.ruleset);
    out.push({
      id: set.id,
      rules: finish(requests, regexOk, refused),
      pages: finish(pages, regexOk, refused),
      tabs: tabs.map(clean),
      hiding: hiding(found),
      generic: { off: found.network.generichideExclusions, on: found.network.generichideInclusions },
      scripts: [...(found.scriptlet?.values() || [])],
      counts: { accepted: found.network.acceptedFilterCount, rejected: found.network.rejectedFilterCount },
    });
  }
  return { sets: out, refused: [...refused].sort() };
}
