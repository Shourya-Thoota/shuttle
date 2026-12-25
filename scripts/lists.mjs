// Pin every filter list for an offline, repeatable build.
// node scripts/lists.mjs --revision <40 hex> --ublock <40 hex> --date <YYYY-MM-DD>
// "--revision" is a commit of easylist/easylist. "--ublock" is a commit of the gh-pages
// branch of uBlockOrigin/uAssets. Pass one of them to refresh only that side.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { extras, listOrigin, ublockLists, ublockOrigin } from "../src/lists.js";

const arg = (name) => (process.argv.includes("--" + name) ? process.argv[process.argv.indexOf("--" + name) + 1] || "" : "");
const revision = arg("revision"), ublock = arg("ublock"), date = arg("date");
if ((!revision && !ublock) || [revision, ublock].some((x) => x && !/^[0-9a-f]{40}$/.test(x)) || !/^\d{4}-\d\d-\d\d$/.test(date))
  throw Error("Pass --revision or --ublock with a full commit and --date as YYYY-MM-DD.");
const origin = listOrigin + revision + "/";
const sha = (text) => createHash("sha256").update(text).digest("hex");

async function read(url, optional = false) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (optional && res.status === 404) return "";
  if (!res.ok) throw Error(url + " returned " + res.status);
  return res.text();
}
/** Keep filters only. A comment starts with "!" and a header sits in brackets. */
const filters = (texts) =>
  [...new Set(texts.flatMap((text) => text.split(/\r?\n/)).map((x) => x.trim()).filter((line) => line && !/^(?:!|\[Adblock|#\s|#$)/i.test(line)))];
const old = JSON.parse(fs.readFileSync("filters/lists.json", "utf8"));
const provenance = { ...old, verified: date, lists: { ...old.lists } };

/** uBlock Origin lists carry "!#if" lines that choose filters, so keep those and the order. */
const directed = (texts) =>
  texts.flatMap((text) => text.split(/\r?\n/)).map((x) => x.trim()).filter((line) => line && (/^!#(?:if|else|endif)\b/.test(line) || !/^(?:!|\[Adblock|#\s|#$)/i.test(line)));
if (ublock) {
  provenance.ublock = { revision: ublock, license: "GPL-3.0-or-later" };
  fs.mkdirSync("filters/ublock", { recursive: true });
  for (const { id, parts } of ublockLists) {
    const texts = await Promise.all(parts.map((path) => read(ublockOrigin + ublock + "/" + path)));
    const lines = directed(texts), count = lines.filter((x) => !x.startsWith("!#")).length;
    if (texts.some((text) => /^!#include\b/m.test(text))) throw Error(id + " names another file. Add that file to its parts.");
    if (count < 100) throw Error("Incomplete " + id);
    const text = lines.join("\n") + "\n";
    fs.writeFileSync("filters/ublock/" + id + ".txt", text);
    provenance.lists[id] = { filters: count, sha256: sha(text), parts: Object.fromEntries(parts.map((path, i) => [path, sha(texts[i])])) };
    console.log(id, count);
  }
}

if (revision) provenance.revision = revision;
for (const list of revision ? ["easylist", "easyprivacy"] : []) {
  const template = await read(origin + list + ".template");
  const listed = [...template.matchAll(/%include easylist:([\w/.-]+\.txt)%/g)].map((m) => m[1]).filter((path) => path.includes("/"));
  // The template leaves out the parts for blockers that run page-script filters.
  const parts = [...new Set([...listed, ...(list === "easylist" ? ["easylist/easylist_specific_uBO.txt"] : ["easyprivacy/easyprivacy_specific_uBO.txt", "easyprivacy/easyprivacy_specific_abp.txt"])])];
  if (parts.length < 8) throw Error("Unexpected template for " + list);
  const texts = await Promise.all(parts.map((path) => read(origin + path, !listed.includes(path))));
  const lines = filters(texts);
  if (lines.length < 10000) throw Error("Incomplete " + list);
  const text = lines.join("\n") + "\n";
  fs.writeFileSync("filters/" + list + ".txt", text);
  provenance.lists[list] = { filters: lines.length, sha256: sha(text), parts: Object.fromEntries(parts.map((path, i) => [path, sha(texts[i])]).filter((_, i) => texts[i])) };
  console.log(list, lines.length, "filters from", parts.length, "parts");
}
fs.mkdirSync("filters/extra", { recursive: true });
await Promise.all((revision ? extras : []).map(async (extra) => {
  const paths = extra.parts ? extra.parts.map((x) => origin + x) : [extra.url];
  const texts = await Promise.all(paths.map((x) => read(x, !!extra.parts)));
  const lines = filters(texts);
  if (lines.length < 100) throw Error("Incomplete " + extra.id);
  const text = lines.join("\n") + "\n";
  fs.writeFileSync("filters/extra/" + extra.id + ".txt", text);
  provenance.lists[extra.id] = { filters: lines.length, sha256: sha(text), ...(extra.url ? { source: extra.url } : { parts: extra.parts.filter((_, i) => texts[i]) }) };
  console.log(extra.id, lines.length);
}));
// Write the lists in a fixed order, because the downloads finish in any order.
provenance.lists = Object.fromEntries(["easylist", "easyprivacy", ...ublockLists.map((x) => x.id), ...extras.map((x) => x.id)].map((id) => [id, provenance.lists[id]]));
fs.writeFileSync("filters/lists.json", JSON.stringify(provenance, null, 1) + "\n");
