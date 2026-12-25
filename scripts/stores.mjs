// Build and check the upload for each store: node scripts/stores.mjs
import { execFileSync } from "node:child_process";
// Chrome comes last, because the build keeps its rule files in public/rules.
const run = (command, args, env = {}) => execFileSync(command, args, { stdio: "inherit", env: { ...process.env, SHUTTLE_SYNC_URL: "https://shuttle.vibhavgpt.com", ...env } });
for (const target of process.argv.length > 2 ? process.argv.slice(2) : ["edge", "opera", "firefox", "chrome"]) {
  const out = target === "chrome" ? "dist" : "dist-" + target;
  console.log("\n" + target);
  run("node", ["scripts/build.mjs"], { SHUTTLE_TARGET: target });
  run("node", ["scripts/check-store.mjs", out]);
  run("python3", ["scripts/package.py", out]);
}
