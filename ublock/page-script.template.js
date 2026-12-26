/*******************************************************************************

    Part of Shuttle. Chooses and runs the scriptlets of uBlock Origin for one page.
    Copyright (C) 2026 Vibhav Thoota, VibhavGPT

    Adapted from scriptlet-begin.template.js and scriptlet.template.js of uBlock Origin
    Copyright (C) 2014-present Raymond Hill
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

// ublock/scripts.mjs fills in the names between "$" signs. The site lists are long, so they
// stay one plain text each. Chrome reads such a text much faster than thousands of small ones.
(function () {
  const bits = $BITS$;
  const wide = $WIDE$;
  const hostOf = (origin) => {
    const from = origin.indexOf("://") + 3, port = origin.indexOf(":", from);
    return from < 3 ? "" : origin.slice(from, port > 0 ? port : undefined);
  };
  /** The host and its parents, then "brand.*" for each of them. */
  const namesOf = (host) => {
    const names = [host];
    for (let at = host.indexOf("."); at >= 0; at = host.indexOf(".", at + 1)) names.push(host.slice(at + 1));
    for (let i = 0, n = names.length; i < n; i++)
      for (let end = names[i].lastIndexOf("."); end > 0; end = names[i].lastIndexOf(".", end - 1)) names.push(names[i].slice(0, end) + ".*");
    return names;
  };
  const maybe = (name) => {
    let hash = Math.imul(0x811c9dc5 ^ 46, 0x01000193);
    for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193);
    const slot = (hash ^ (hash >>> 15)) & 0x1ffff;
    return ((bits.charCodeAt((slot / 6) | 0) - 48) >> slot % 6) & 1;
  };
  const at = document.location, parents = at.ancestorOrigins;
  // A blank frame belongs to the page that made it.
  let origin = at.origin;
  if (origin === "null" || !origin.includes("://")) origin = self.origin !== "null" ? self.origin : Array.from(parents || []).find((x) => x !== "null") || "";
  const host = hostOf(origin);
  if (!host) return;
  const names = namesOf(host), wanted = names.filter(maybe);
  if (maybe("*")) wanted.push("*");
  if ($ANCESTORS$ && parents?.length) wanted.push(...namesOf(hostOf(parents[parents.length - 1])).map((x) => x + ">>").filter(maybe));
  const todo = new Set();
  if (wanted.length) find();
  for (const [needle, forHost, forPath, refs] of wide)
    if (names.some((x) => x.includes(needle) && !x.endsWith(".*") && new RegExp(forHost).test(x)) && (!forPath || new RegExp(forPath).test(at.pathname)))
      for (const ref of refs) todo.add(ref);
  // 0 means that a filter switched scriptlets off here, and ~n takes back number n.
  if (!todo.size || todo.has(0)) return;
  const refs = [...todo].filter((x) => x > 0 && !todo.has(~x));
  if (refs.length) run(refs);

  function find() {
    const sites = $SITES$;
    for (const name of wanted) {
      const found = sites.indexOf(" " + name + " ");
      if (found < 0) continue;
      const group = sites.lastIndexOf(";", found) + 1;
      for (const ref of sites.slice(group, sites.indexOf("|", group)).split(",")) todo.add(+ref);
    }
  }

  function run(refs) {
    const scriptletGlobals = {};
    // A few sites keep a setting in base64. The list below has it in plain text.
    const base64Of = (text) => btoa(text);
    // Each call is "scriptlet,argument,argument". The numbers are places in the two lists.
    const calls = $CALLS$.split(";");
    const args = $ARGS$;

    $FUNCTIONS$

    const scriptlets = [$REFERENCES$];
    for (const ref of refs) {
      const [which, ...values] = calls[ref].split(",");
      try {
        scriptlets[which](...values.map((x) => args[x]));
      } catch {}
    }
  }
})();
