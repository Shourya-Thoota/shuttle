/*******************************************************************************

    Part of Shuttle. Packs the scriptlets of uBlock Origin into page scripts.
    Copyright (C) 2026 Vibhav Thoota, VibhavGPT

    Adapted from platform/mv3/extension/js/offscreen/make-scriptlets.js and
    scriptlet.template.js of uBlock Origin
    Copyright (C) 2017-present Raymond Hill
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

import fs from "node:fs";
import { transform } from "esbuild";
import { bitTable } from "../src/buckets.js";
import { literal } from "../scripts/plain.mjs";
import { isHnRegexOrPath } from "./js/offscreen/make-utils.js";
import { literalStrFromRegex } from "./js/offscreen/regex-analyzer.js";
import redirectResources from "./js/redirect-resources.js";
import { builtinScriptlets } from "./js/resources/scriptlets.js";

/** Every scriptlet by name and by alias. */
const scriptlets = new Map();
for (const { name, aliases = [], fn, world = "MAIN", dependencies = [], requiresTrust = false } of builtinScriptlets) {
  const entry = { name, id: fn.name, code: fn.toString(), world, dependencies, requiresTrust };
  for (const x of [name, ...aliases]) scriptlets.set(x, entry);
}
// The redirect files that are also usable as "+js(name)".
let files = 0;
for (const [name, { alias = [], data }] of redirectResources) {
  if (data !== "text" || !name.endsWith(".js")) continue;
  const body = fs.readFileSync(new URL("web_accessible_resources/" + name, import.meta.url), "utf8").replace(/\/\*.+?\*\//gs, "").trim();
  const id = "file" + files++;
  const code = /^function\s+[^(]+\(.*?\)\s*\{.*\}$/s.test(body) ? `function ${id}(...args) {\n(${body})(...args)\n}` : `function ${id}() {\n${body}\n}`;
  for (const x of [name, ...[alias].flat()]) scriptlets.set(x, { name, id, code, world: "MAIN", dependencies: [], requiresTrust: false });
}

/** A target such as "/^site\d+\.com$/" or "site.com/path". */
function wideTarget(target) {
  const literal = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (target[0] !== "/") {
    const at = target.indexOf("/"), host = target.slice(0, at);
    return [host, "(?:^|\\.)" + literal(host) + "$", "^" + literal(target.slice(at))];
  }
  const at = target.indexOf("\\/");
  const host = at < 0 ? target.slice(1, -1) : target.slice(1, at) + "$";
  return [literalStrFromRegex(host), host, at < 0 ? "" : "^" + target.slice(at, -1)];
}

const template = fs.readFileSync(new URL("page-script.template.js", import.meta.url), "utf8");
const banner = `/* Contains scriptlets of uBlock Origin, https://github.com/gorhill/uBlock
   Copyright (C) 2014-present Raymond Hill and contributors. License: GPL-3.0-or-later.
   Full source with comments: the source ZIP of this release, https://shuttle.vibhavgpt.com/support.html#source

   This file runs the ad-blocking fixes that the public filter lists name for a site. On any
   other site it stops after a few steps. The build fills in these lists:
     bits   a table with one bit for each listed site name. It answers "not listed" without a search.
     wide   the sites that a pattern names
     sites  "numbers of the calls| site site ;" for each group of sites
     calls  "scriptlet,argument,argument;" with places in the lists "scriptlets" and "args"
     args   the arguments in plain text. A few sites keep a setting in base64, and base64Of makes it. */
`;

/**
 * Pack the scriptlet filters of one set into files. Each file belongs to one world, and
 * a page finds out in a few steps that nothing in it is for that page.
 */
export async function packScripts(filters, name) {
  // A scriptlet for every site gets a file of its own. In the large one it would unpack
  // all the others on every page.
  const every = (x) => !!x.matches?.includes("*");
  const parts = [await pack(filters.filter((x) => !every(x)), name)];
  if (filters.some(every)) parts.push(await pack(filters.filter((x) => every(x) || !x.matches), name + "-all"));
  return {
    files: parts.flatMap((x) => x.files),
    hosts: parts[0].hosts,
    calls: parts.reduce((n, x) => n + x.calls, 0),
    unknown: parts.flatMap((x) => x.unknown),
  };
}
async function pack(filters, name) {
  const worlds = {}, unknown = [];
  for (const world of ["MAIN", "ISOLATED"])
    worlds[world] = { args: new Map(), calls: new Map([["", 0]]), used: new Map(), code: new Map(), hosts: new Map(), wide: new Map() };
  const put = (map, key, make = map.size) => {
    if (!map.has(key)) map.set(key, make);
    return map.get(key);
  };
  const aim = (to, targets = [], ref) => {
    for (const target of targets) put(isHnRegexOrPath(target) ? to.wide : to.hosts, target, new Set()).add(ref);
  };
  // An exception has no "matches". It comes last, and counts only for a call that exists.
  for (const { args, matches, excludeMatches, trustedSource } of [...filters].sort((a, b) => !a.matches - !b.matches)) {
    if (!args.length) {
      // "site.com#@#+js()" switches off every scriptlet on that site.
      for (const world of Object.values(worlds)) aim(world, excludeMatches, 0);
      continue;
    }
    const entry = scriptlets.get(args[0].endsWith(".js") ? args[0] : args[0] + ".js");
    if (!entry || (entry.requiresTrust && !trustedSource)) {
      unknown.push(args.join(", "));
      continue;
    }
    const to = worlds[entry.world];
    if (!matches) {
      const call = to.calls.get(JSON.stringify([to.used.get(entry.id), ...args.slice(1).map((x) => to.args.get(x))]));
      if (call) aim(to, excludeMatches, ~call);
      continue;
    }
    if (!to.used.has(entry.id)) {
      put(to.used, entry.id);
      for (const queue = [entry]; queue.length; ) {
        const { id, code, dependencies } = queue.shift();
        if (to.code.has(id)) continue;
        to.code.set(id, code);
        queue.push(...dependencies.map((x) => scriptlets.get(x)));
      }
    }
    const call = put(to.calls, JSON.stringify([to.used.get(entry.id), ...args.slice(1).map((x) => put(to.args, x))]));
    aim(to, matches, call);
    aim(to, excludeMatches, ~call);
  }
  const out = { files: [], hosts: 0, calls: 0, unknown };
  for (const [world, { args, calls, used, code, hosts, wide }] of Object.entries(worlds)) {
    if (used.size === 0) continue;
    // Sites with the same scriptlets share a group: "12,45| host host host ;".
    const lines = new Map();
    for (const [host, refs] of [...hosts].sort(([a], [b]) => (a < b ? -1 : 1))) put(lines, [...refs].sort((a, b) => a - b).join(), []).push(host);
    const words = [...args.keys()];
    const values = {
      $BITS$: bitTable([...hosts.keys()].map((x) => "." + x)),
      $SITES$: ";" + [...lines].map(([refs, list]) => refs + "| " + list.join(" ") + " ;").join(""),
      $WIDE$: [...wide].map(([target, refs]) => [...wideTarget(target), [...refs]]),
      $ANCESTORS$: [...hosts.keys()].some((x) => x.endsWith(">>")),
      $CALLS$: [...calls.keys()].map((x) => x.slice(1, -1)).join(";"),
    };
    let text = template;
    for (const [key, value] of Object.entries(values)) text = text.replaceAll(key, () => JSON.stringify(value));
    text = text.replace("$ARGS$", () => "[\n" + words.map((x) => "      " + literal(x) + ",\n").join("") + "    ]").replace("$FUNCTIONS$", () => [...code.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map((x) => x[1]).join("\n\n"))
      .replace("$REFERENCES$", () => [...used.keys()].join(", "));
    // Store reviewers read these files, so they keep their names and lines.
    const readable = await transform(text, { target: "chrome128", legalComments: "none" });
    out.files.push({ world, name: "scripts-" + name + (world === "MAIN" ? "" : "-side"), code: banner + readable.code });
    out.hosts += hosts.size + wide.size;
    out.calls += calls.size - 1;
  }
  return out;
}
