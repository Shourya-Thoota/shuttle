import { build as vite } from "vite";
import { build } from "esbuild";
import fs from "node:fs";
import { fixed } from "../src/fixed.js";
import { network, rule, standInRules, tier, warning } from "../src/rules.js";
import { createHash } from "node:crypto";
import { marks } from "../src/buckets.js";
import { mergeRules, packPopups } from "../src/compile.js";
import { build as compileLists, lists, pinned } from "./list-sets.mjs";

function readDotEnvSyncUrl() {
  try {
    const raw = fs.readFileSync(".env", "utf8");
    const line = raw.split(/\r?\n/).find((l) => /^\s*SHUTTLE_SYNC_URL\s*=/.test(l));
    return line ? line.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "") : "";
  } catch {
    return "";
  }
}

// Every store gets its own build. They differ only where a browser or its store rules differ.
const target = process.env.SHUTTLE_TARGET || "chrome";
if (!["chrome", "edge", "opera", "firefox"].includes(target)) throw Error("Unknown SHUTTLE_TARGET " + target);
const firefox = target === "firefox", out = "dist" + (target === "chrome" ? "" : "-" + target);
const minify = target !== "opera"; // Opera reviews readable code faster.

const syncUrl =
  process.env.SHUTTLE_SYNC_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN
    ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
    : "") ||
  readDotEnvSyncUrl();
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const manifest = read("public/manifest.json");
if (syncUrl) {
  const url = new URL(syncUrl);
  if (!/^https?:$/.test(url.protocol))
    throw Error("SHUTTLE_SYNC_URL must use http or https.");
  // The policy already allows every https address. A local test server may use http.
  const csp = manifest.content_security_policy.extension_pages;
  if (url.protocol === "http:") manifest.content_security_policy.extension_pages = csp + " " + url.origin;
}

// Compile every list. Each optional list gets its own files, so it costs nothing
// until someone turns it on.
const accepted = new Set(read("filters/regex.json"));
const built = await compileLists((pattern) => accepted.has(pattern));
// A new expression needs an answer from Chrome first. See scripts/regex.mjs.
const refused = new Set(read("filters/regex-refused.json"));
const unknown = built.refused.filter((x) => !refused.has(x));
if (unknown.length) throw Error("Run node scripts/regex.mjs. Chrome has not checked " + unknown.length + " expressions.");
const isAllow = (r) => r.action.type === "allow" || r.action.type === "allowAllRequests";
const { core, extra } = built;
/** Chrome knows "topDomains" from version 145 and Firefox not at all. An unknown name would widen
    the rule to every site, so use the site that made the request. Firefox also lacks header conditions. */
const portable = (rules) => rules.filter(({ condition: c }) => !firefox || (!c.responseHeaders && !c.excludedResponseHeaders)).map((r) => {
  const { topDomains, excludedTopDomains, ...condition } = r.condition;
  if (!topDomains && !excludedTopDomains) return r;
  if (condition.initiatorDomains || condition.excludedInitiatorDomains) throw Error("A rule has both kinds of site list.");
  return { ...r, condition: { ...condition, ...(topDomains && { initiatorDomains: topDomains }), ...(excludedTopDomains && { excludedInitiatorDomains: excludedTopDomains }) } };
});
for (const id of Object.keys(built.rules)) built.rules[id] = portable(built.rules[id]);
const listed = {
  ads: [...built.rules.ads.filter((r) => !isAllow(r)), ...standInRules("ads")],
  trackers: [...built.rules.trackers.filter((r) => !isAllow(r)), ...standInRules("trackers")],
  malvertising: built.rules.malvertising,
  compatibility: [...built.rules.ads, ...built.rules.trackers].filter(isAllow),
};

const resourcesOf = manifest.declarative_net_request.rule_resources = [];
const files = new Map(); // Everything that goes to dist/rules after the page build.
fs.mkdirSync("public/rules", { recursive: true });
let ruleCount = 0, patternCount = 0;
const blockedHosts = new Set(), adHosts = new Set(), trackerHosts = new Set(), firm = [];
const count = (id, rules) => {
  ruleCount += rules.length;
  patternCount += rules.filter((r) => r.condition.regexFilter).length;
  // Chrome guarantees room for 30,000 static rules and 1,000 expressions. Past that an
  // install can fail. Leave room for expressions in the user's own lists.
  if (!rules.length || ruleCount > 30000 || patternCount > 600) throw Error("Invalid static rule budget in " + id);
};
for (const id of network) {
  const path = "rules/" + id + ".json";
  const rules = mergeRules([...fixed.filter((e) => e.category === id).map((e) => rule(e, 0)), ...(listed[id] || [])]);
  count(id, rules);
  for (const { action, condition } of rules)
    for (const host of action.type !== "block" || condition.urlFilter || condition.regexFilter || condition.initiatorDomains ? [] : condition.requestDomains || []) {
      blockedHosts.add(host);
      if (id === "trackers" || id === "strict") trackerHosts.add(host);
      else if (id === "ads") adHosts.add(host);
    }
  // An "$important" ad filter beats every exception, also the one for a site where the
  // user switched ads off. live.ts takes these back on such a site.
  if (id === "ads") firm.push(...rules.filter((r) => r.priority >= tier.important).map((r) => r.condition));
  fs.writeFileSync("public/" + path, JSON.stringify(rules));
  resourcesOf.push({ id, enabled: true, path });
}
// A page on a listed scam site opens Shuttle's warning instead.
const harmful = built.harmful.map(({ condition }, i) => ({ id: i + 1, ...warning(condition) }));
count("harmful", harmful);
files.set("harmful.json", JSON.stringify(harmful));
resourcesOf.push({ id: "harmful", enabled: true, path: "rules/harmful.json" });
for (const { id } of extra) {
  const rules = mergeRules(built.rules[id]);
  if (!rules.length) continue;
  if(id==="cookies"){
    const hosts=rules.flatMap(r=>r.action.type==="block"&&!r.condition.regexFilter&&!r.condition.urlFilter&&!r.condition.initiatorDomains?r.condition.requestDomains||[]:[]);
    files.set("notice-domains.json",JSON.stringify([...new Set(hosts)].sort()));
  }
  files.set("list-" + id + ".json", JSON.stringify(rules));
  resourcesOf.push({ id: "list-" + id, enabled: false, path: "rules/list-" + id + ".json" });
}

const hasNames = ({ names, loose }) => names.length > 2 || !!loose;
const index = { scripts: {}, generic: [], popups: {}, sources: {} };
const all = [core, ...extra];
// Updates compare against these fingerprints and compile only the new lines.
for (const { id, text } of lists) {
  files.set("known-" + id + ".bin", Buffer.from(marks(text.split("\n").filter((x) => x && !x.startsWith("!#"))).buffer));
  const { parts, source } = pinned.lists[id];
  index.sources[id] = source || (Array.isArray(parts) ? parts : Object.keys(parts));
}
files.set("fixed.bin", Buffer.from(marks(fixed.flatMap((e) => e.domains || (e.host ? [e.host] : []))).buffer));
// Sites that serve only ads. src/popups.ts closes a new tab that opens one.
files.set("ad-hosts.bin", Buffer.from(marks(built.adHosts).buffer));
files.set("firm.json", JSON.stringify(firm));
const pageScripts = [];
for (const { id, popups, scripts, pages } of all) {
  files.set("pages-" + id + ".json", JSON.stringify({ sites: pages.sites, wide: pages.wide, ...((id === "cookies" || id === "ai") && { generic: pages.generic }) }));
  if (scripts.unknown.length) console.warn("Page scripts without a match in " + id + ":", scripts.unknown.slice(0, 5));
  if (scripts.files.length) index.scripts[id] = scripts.files.map(({ name, world }) => ({ name, world }));
  pageScripts.push(...scripts.files);
  if (id !== "core" && hasNames(pages.generic)) index.generic.push(id);
  if (popups.length) index.popups[id] = packPopups(popups);
}
files.set("index.json", JSON.stringify(index));
// An ad network that also tracks counts as an ad.
files.set("tracker-hosts.bin", Buffer.from(marks([...trackerHosts].filter((h) => !adHosts.has(h))).buffer));
const filterBuild = createHash("sha256").update([...files.values(), ...pageScripts.map((x) => x.code)].join("\n")).digest("hex").slice(0, 16);

const listCounts = Object.fromEntries(Object.entries(pinned.lists).map(([id, x]) => [id, x.filters]));
// The website demo shows the same numbers. See scripts/demo.mjs.
fs.writeFileSync("filters/counts.json", JSON.stringify({ hosts: blockedHosts.size, lists: listCounts, date: pinned.verified }, null, 1) + "\n");
console.log("Static rules:", ruleCount, "· expressions:", patternCount, "· page filters:", core.pages.count, "for", Object.keys(core.pages.sites).length, "sites · page scripts:", core.scripts.calls, "for", core.scripts.hosts, "sites");
console.log("Distinct bundled blocklist hostnames:", blockedHosts.size);
console.log("Optional lists:", extra.map((x) => x.id + " " + built.rules[x.id].length).join(", "));
const define = {
  __HOST_COUNT__: String(blockedHosts.size),
  __LIST_COUNTS__: JSON.stringify(listCounts),
  __LIST_DATE__: JSON.stringify(pinned.verified),
  __LIST_REVISION__: JSON.stringify(pinned.revision),
  __UBLOCK_REVISION__: JSON.stringify(pinned.ublock.revision),
  __TARGET__: JSON.stringify(target),
  __SYNC_URL__: JSON.stringify(syncUrl),
  __FILTER_BUILD__: JSON.stringify(filterBuild),
};
await vite({
  define,
  logLevel: "warn",
  build: {
    outDir: out,
    minify: minify && "esbuild",
    target: "chrome128",
    rollupOptions: {
      input: ["popup.html", "dashboard.html", "blocked.html"],
    },
  },
});
if (firefox) {
  delete manifest.minimum_chrome_version;
  // The helper for short links exists for the other browsers only.
  delete manifest.optional_permissions;
  for (const x of manifest.web_accessible_resources) delete x.use_dynamic_url;
  manifest.background = { scripts: ["worker.js"] };
  manifest.browser_specific_settings = { gecko: { id: "shuttle@vibhavgpt.com", strict_min_version: "153.0", data_collection_permissions: {
    // Only an account sends data, and src/consent.ts asks first.
    required: ["none"], optional: ["authenticationInfo", "browsingActivity", "personallyIdentifyingInfo"],
  } } };
}
fs.writeFileSync(out + "/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
for (const [name, content] of files)
  if (target === "opera" && name.endsWith(".bin")) {
    // Opera's store refuses .bin files. src/target.ts reads both forms.
    const table = new Uint32Array(content.buffer, content.byteOffset, content.length / 4);
    fs.writeFileSync(out + "/rules/" + name.replace(".bin", ".json"), JSON.stringify([...table]));
  } else fs.writeFileSync(out + "/rules/" + name, content);
const script = (name, source, more = {}) =>
  build({
    entryPoints: ["src/" + source + ".ts"],
    bundle: true,
    minify,
    format: "iife",
    define: { ...define, ...more },
    // Chrome reads a long quoted string twice as fast as a template, and hide.js has one.
    supported: { "template-literal": false },
    outfile: out + "/" + name + ".js",
  });
await Promise.all([
  script("worker", "worker"),
  script("content", "content"),
  script("hide", "hide", { __GENERIC__: JSON.stringify(core.pages.generic) }),
  script("no-popups", "noPopups"),
  script("privacy-signal", "privacySignal"),
]);
for (const { name, code } of pageScripts) fs.writeFileSync(out + "/" + name + ".js", code);
// The harmless files that answer blocked requests.
fs.cpSync("ublock/web_accessible_resources", out + "/web_accessible_resources", { recursive: true, filter: (x) => !x.endsWith("README.txt") });
{
  // The stores refuse encoded text, so this stand-in gets its empty page in plain text.
  const file = out + "/web_accessible_resources/googlesyndication_adsbygoogle.js", text = fs.readFileSync(file, "utf8");
  const plain = text.replace(/'data:text\/html;charset=utf-8;base64,([A-Za-z0-9+/=]+)'/, (_, page) =>
    "'data:text/html;charset=utf-8," + Buffer.from(page, "base64").toString().replace(/\r?\n */g, "") + "' /* Shuttle: was base64 */");
  if (plain === text) throw Error("Check the frame address in googlesyndication_adsbygoogle.js.");
  fs.writeFileSync(file, plain);
}
for (const { id, pages: p } of extra)
  if (index.generic.includes(id))
    fs.writeFileSync(out + "/generic-" + id + ".js",
      "(g=>globalThis.shuttleAdd?shuttleAdd(g):(globalThis.shuttleWait??=[]).push(g))(" + JSON.stringify(p.generic) + ")\n");
fs.mkdirSync(out + "/notices", { recursive: true });
for (const file of ["LICENSE", "LICENSE-MIT", "THIRD-PARTY.md", "PRIVACY.md", "SECURITY.md"])
  fs.copyFileSync(file, out + "/notices/" + (file.includes(".") ? file : file + ".txt"));
for (const pkg of ["react", "react-dom", "scheduler", "tldts", "tldts-core"])
  fs.copyFileSync(
    "node_modules/" + pkg + "/LICENSE",
    out + "/notices/" + pkg + ".txt",
  );
for (const file of ["lists", "editorial", "vendor-domains"])
  fs.copyFileSync(
    "filters/" + file + ".json",
    out + "/notices/" + file + ".json",
  );

fs.copyFileSync(
  "filters/HAGEZI-LICENSE.txt",
  out + "/notices/HAGEZI-LICENSE.txt",
);
fs.copyFileSync("ublock/lib/csstree/LICENSE", out + "/notices/csstree.txt");
fs.copyFileSync("node_modules/@mozilla/readability/LICENSE.md", out + "/notices/readability.txt");
