// Ask Chrome which expressions in the pinned lists it accepts, and write them down.
// Chrome gives each expression a small memory budget. Run this after scripts/lists.mjs:
// node scripts/regex.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { compiled } from "./list-sets.mjs";

const wanted = new Map();
const { sets } = await compiled(() => true);
for (const { rules, pages } of sets)
  for (const { condition: c } of [...rules, ...pages])
    if (c.regexFilter) wanted.set(c.regexFilter, (wanted.get(c.regexFilter) || new Set()).add(!!c.isUrlFilterCaseSensitive));

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "shuttle-regex-"));
const extension = path.join(folder, "extension");
fs.mkdirSync(extension);
fs.writeFileSync(path.join(extension, "manifest.json"), JSON.stringify({
  manifest_version: 3, name: "Expression check", version: "1", permissions: ["declarativeNetRequest"], background: { service_worker: "worker.js" },
}));
fs.writeFileSync(path.join(extension, "worker.js"), "");
const context = await chromium.launchPersistentContext(path.join(folder, "profile"), {
  channel: "chromium", ignoreDefaultArgs: ["--disable-extensions"], executablePath: process.env.CHROMIUM_PATH || undefined, headless: true,
  args: ["--no-sandbox", "--disable-extensions-except=" + extension, "--load-extension=" + extension],
});
try {
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent("serviceworker"));
  const answers = await worker.evaluate(async (list) => {
    const out = [];
    for (const [regex, modes] of list) {
      const all = await Promise.all(modes.map((isCaseSensitive) => chrome.declarativeNetRequest.isRegexSupported({ regex, isCaseSensitive })));
      out.push([regex, all.every((x) => x.isSupported), all.find((x) => !x.isSupported)?.reason || ""]);
    }
    return out;
  }, [...wanted].map(([regex, modes]) => [regex, [...modes]]));
  const good = answers.filter((x) => x[1]).map((x) => x[0]).sort(), bad = answers.filter((x) => !x[1]).map((x) => x[0]).sort();
  fs.writeFileSync("filters/regex.json", JSON.stringify(good, null, 1) + "\n");
  fs.writeFileSync("filters/regex-refused.json", JSON.stringify(bad, null, 1) + "\n");
  console.log(good.length, "expressions accepted,", answers.length - good.length, "refused");
  for (const [regex, ok, reason] of answers) if (!ok) console.log(" ", reason, regex.slice(0, 160));
} finally {
  await context.close();
  fs.rmSync(folder, { recursive: true, force: true });
}
