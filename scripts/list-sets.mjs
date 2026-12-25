// Read the pinned lists, check each one against its hash, compile them with the compiler
// of uBlock Origin and give the result the forms that Shuttle uses.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { compileCosmetic, genericTable, popupRule, readNetwork } from "../src/compile.js";
import { extras, ublockLists } from "../src/lists.js";
import { placed, tier } from "../src/rules.js";
import { compileSets } from "../ublock/compile.mjs";
import { packScripts } from "../ublock/scripts.mjs";

export const pinned = JSON.parse(fs.readFileSync("filters/lists.json", "utf8"));
const listText = (id, file) => {
  const text = fs.readFileSync(file, "utf8");
  if (createHash("sha256").update(text).digest("hex") !== pinned.lists[id].sha256)
    throw Error(file + " does not match filters/lists.json.");
  return { id, text };
};
// Only lists by the uBlock Origin authors may use every page script.
const ublock = (set) => ublockLists.filter((x) => x.set === set).map(({ id }) => ({ ...listText(id, "filters/ublock/" + id + ".txt"), trusted: true }));
const easylist = (id, folder = "") => listText(id, "filters/" + folder + id + ".txt");
const own = { id: "shuttle", text: fs.readFileSync("filters/shuttle.txt", "utf8") };

/** The core sets come first. Each optional list is a set of its own. */
const coreSets = ["ads", "trackers", "malvertising"];
export const sets = [
  { id: "ads", core: true, lists: [...ublock("ads"), easylist("easylist"), own] },
  { id: "trackers", core: true, lists: [...ublock("trackers"), easylist("easyprivacy")] },
  { id: "malvertising", core: true, lists: ublock("malvertising") },
  ...extras.map(({ id }) => ({ id, lists: [easylist(id, "extra/"), ...ublock(id)] })),
];
/** The lists with a public source. The daily update compares its copy with these. */
export const lists = sets.flatMap((x) => x.lists).filter((x) => x !== own);

// Chrome has no "brand.*" for the site list of a request rule, so write the usual endings.
const endings = "com co.uk de fr it es nl be at ch ie pl pt cz sk hu ro gr se dk no fi ca com.au co.nz in co.in co.jp com.br com.mx com.tr ae sg com.sg org net eu".split(" ");
export const compiled = (regexOk) => compileSets(sets, { endings, regexOk });

const isWide = (host) => host.includes("/");
/** Every hiding filter of some sets, as the records and tables that pages read. */
function pagesOf(found, texts) {
  const sites = new Map(), wide = new Map();
  const add = (host, value) => {
    if (host.endsWith(">>")) throw Error("Add support for “" + host + "” in src/page.ts.");
    const to = isWide(host) ? wide : sites;
    if (!to.has(host)) to.set(host, new Set());
    to.get(host).add(value);
  };
  for (const x of found) {
    for (const [host, value] of x.hiding.sites) add(host, value);
    for (const host of x.generic.off) add(host, "!");
    for (const host of x.generic.on) add(host, "!+");
  }
  // "$elemhide" and "$specifichide" switch off hiding filters on one site.
  const switches = texts.flatMap((text) => text.split("\n")).filter((line) => /^@@.*\$.*\b(?:elemhide|ehide|specifichide|shide)\b/.test(line)).map((line) => readNetwork(line));
  for (const [host, lines] of Object.entries(compileCosmetic([], switches).sites)) for (const line of lines.split("\n")) if (line !== "!") add(host, line);
  const generic = [...new Set(found.flatMap((x) => x.hiding.generic))];
  return {
    generic: genericTable(generic),
    sites: Object.fromEntries([...sites].sort(([a], [b]) => (a < b ? -1 : 1)).map(([host, lines]) => [host, [...lines].sort().join("\n")])),
    wide: [...wide].map(([target, lines]) => [...wideTarget(target), [...lines].sort().join("\n")]),
    count: found.reduce((n, x) => n + x.hiding.count, 0),
  };
}
/** "/^site\d+\.com$/" and "site.com/path" as a pattern for the host and one for the path. */
function wideTarget(target) {
  const literal = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (target[0] !== "/") {
    const at = target.indexOf("/");
    return ["(?:^|\\.)" + literal(target.slice(0, at)) + "$", "^" + literal(target.slice(at))];
  }
  const at = target.indexOf("\\/");
  return at < 0 ? [target.slice(1, -1), ""] : [target.slice(1, at) + "$", "^" + target.slice(at, -1)];
}

/** Rules, page filters, page scripts and new-tab filters of every list. */
export async function build(regexOk) {
  const { sets: found, refused } = await compiled(regexOk);
  const core = found.slice(0, coreSets.length), rest = found.slice(coreSets.length);
  const base = (id) => (coreSets.includes(id) ? tier[id] : tier.ads);
  const rulesOf = (x) => x.rules.map((rule) => placed(rule, base(x.id)));
  const popupsOf = (x) => [...x.tabs, ...x.pages.filter((r) => r.condition.urlFilter || r.condition.regexFilter)]
    .map(({ action, condition }) => popupRule({ allow: action.type === "allow", condition }));
  const textsOf = (id) => sets.find((x) => x.id === id).lists.map((x) => x.text);
  const group = async (id, members) => ({
    id,
    pages: pagesOf(members, members.flatMap((x) => textsOf(x.id))),
    popups: members.flatMap(popupsOf),
    scripts: await packScripts(members.flatMap((x) => x.scripts), id),
  });
  return {
    refused,
    rules: Object.fromEntries(found.map((x) => [x.id, rulesOf(x)])),
    core: await group("core", core),
    extra: await Promise.all(rest.map(async (x) => group(x.id, [x]))),
    /** Hosts that serve only ads. A new tab that opens there is an ad. */
    adHosts: core[0].pages.filter((r) => Object.keys(r.condition).join() === "requestDomains").flatMap((r) => r.condition.requestDomains),
    harmful: core[2].pages,
    counts: Object.fromEntries(found.map((x) => [x.id, x.counts])),
  };
}
