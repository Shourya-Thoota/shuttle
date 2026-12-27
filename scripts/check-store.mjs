// Fail the package step when the build cannot pass a Chrome Web Store review.
import fs from "node:fs";
import path from "node:path";
import { parseAst } from "vite";
import { encoded } from "./plain.mjs";

const dist = process.argv[2] || "dist", firefox = dist.endsWith("firefox");
const fail = (message) => {
  console.error("\nStore check failed\n  " + message + "\n");
  process.exit(1);
};
const read = (file) => fs.readFileSync(path.join(dist, file), "utf8");
const manifest = JSON.parse(read("manifest.json"));

if (manifest.manifest_version !== 3) fail("Use Manifest V3.");
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest.version))
  fail("The version must have three numeric parts.");
if (!manifest.name || manifest.name.length > 75)
  fail("The name must be 1 to 75 characters.");
if (!manifest.description || manifest.description.length > 132)
  fail("The description must be 1 to 132 characters.");
if (!manifest.icons?.["128"]) fail("Add a 128×128 store icon.");
if (!fs.existsSync(path.join(dist, manifest.icons["128"])))
  fail("The 128×128 icon file is missing.");

const banned = [
  "debugger",

  "nativeMessaging",
  "management",
  "downloads",
  "downloads.open",
  "history",
  "cookies",
  "geolocation",
  "mdns",
  "tts",
  "ttsEngine",
  "wallpaper",
];
const permissions = [
  ...(manifest.permissions || []),
  ...(manifest.optional_permissions || []),
];
for (const permission of permissions)
  if (banned.includes(permission) && !(permission==="nativeMessaging" && !manifest.permissions.includes(permission)))
    fail("Remove the high-risk “" + permission + "” permission.");

if (!(firefox ? manifest.background?.scripts : manifest.background?.service_worker)) fail("Add the service worker.");
if (/chrome|firefox|edge|opera/i.test(manifest.name + manifest.description)) fail("Leave browser names out of the name and the description.");
if (!manifest.action?.default_popup) fail("Add the extension panel popup.");
if (!manifest.options_page) fail("Add the options page.");
if (!manifest.host_permissions?.length) fail("Add the filtering host permissions.");

const csp = manifest.content_security_policy?.extension_pages || "";
const scriptSrc = /script-src([^;]*)/.exec(csp)?.[1] || "";
if (!scriptSrc.includes("'self'")) fail("The CSP must allow local scripts.");
if (/unsafe-eval|unsafe-inline|https?:|\*/i.test(scriptSrc))
  fail("The extension CSP must not allow remote or inline scripts.");
if (!csp.includes("connect-src")) fail("Add connect-src to the CSP.");

const resources = manifest.declarative_net_request?.rule_resources || [];
if (!resources.length) fail("Add declarativeNetRequest rule resources.");
// Chrome's own limits. Past them an extension does not install, or loses rules.
if (resources.length > 100 || resources.filter((x) => x.enabled).length > 50)
  fail("Chrome allows 100 rule files, and 50 that are on.");
for (const resource of resources) {
  const file = path.join(dist, resource.path);
  if (!fs.existsSync(file)) fail("Missing rule file " + resource.path);
  const rules = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(rules) || !rules.length)
    fail("Empty rule file " + resource.path);
  if (new Set(rules.map((rule) => rule.id)).size !== rules.length)
    fail("Duplicate rule IDs in " + resource.path);
}

/** Find a call that turns text into code: eval(…), Function(…) or new Function(…). */
function codeFromText(node) {
  if (!node || typeof node !== "object") return "";
  if ((node.type === "CallExpression" || node.type === "NewExpression") && node.callee.type === "Identifier" && ["eval", "Function"].includes(node.callee.name))
    return (node.type === "NewExpression" ? "new " : "") + node.callee.name + "()";
  for (const value of Object.values(node))
    for (const child of Array.isArray(value) ? value : [value]) {
      const found = codeFromText(child);
      if (found) return found;
    }
  return "";
}

const scripts = [];
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith(".js")) scripts.push(full);
  }
}
walk(dist);
for (const file of scripts) {
  const text = fs.readFileSync(file, "utf8");
  // A filter can hold "new Function(" as text to look for. Only real code counts.
  if (/\beval\b|\bFunction\s*\(/.test(text)) {
    const made = codeFromText(parseAst(text));
    if (made) fail("Remove " + made + " from " + path.relative(dist, file));
  }
  if (/<script[^>]+src=["']https?:/i.test(text))
    fail("Remove the remote script reference in " + path.relative(dist, file));
  if (fs.statSync(file).size > 50 * 1024 * 1024)
    fail("A script file is larger than 50 MB.");
}

// Chrome's store counts encoded text as obfuscated code. It refused Shuttle for one error message.
(function plainOnly(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) plainOnly(full);
    else if (/\.(?:js|json|html|css)$/.test(entry.name)) {
      const text = fs.readFileSync(full, "utf8");
      const found = encoded(text)[0] || /\batob\(\s*\\?["'`][A-Za-z0-9+/_-]{4,}/.exec(text)?.[0];
      if (found) fail("Write this in plain text in " + path.relative(dist, full) + ": " + found.slice(0, 80));
    }
  }
})(dist);

// A missing table fails without a sound: Shuttle would keep running and just miss ads.
for (const name of ["ad-hosts", "tracker-hosts", "fixed"])
  if (![".bin", ".json"].some((x) => fs.existsSync(path.join(dist, "rules", name + x)))) fail("Missing lookup table rules/" + name);
if (!JSON.parse(read("rules/pages-cookies.json")).generic?.names) fail("The cookie notice filters for every site are missing.");

for (const notice of [
  "notices/PRIVACY.md",
  "notices/SECURITY.md",
  "notices/LICENSE.txt",
  "notices/LICENSE-MIT.txt",
  "notices/THIRD-PARTY.md",
])
  if (!fs.existsSync(path.join(dist, notice)))
    fail("Missing " + notice);

if (manifest.version !== JSON.parse(fs.readFileSync("package.json", "utf8")).version)
  fail("package.json and manifest.json versions differ.");

console.log(
  "Store check passed: " +
    manifest.name +
    " " +
    manifest.version +
    " · " +
    scripts.length +
    " scripts · " +
    resources.length +
    " rule sets",
);
