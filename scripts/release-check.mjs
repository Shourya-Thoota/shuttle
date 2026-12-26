// Check that a version may get a GitHub release: it is live on the website, its extension
// is the one this code builds, and its source package is this code. The release workflow runs it.
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const site = "https://shuttle.vibhavgpt.com", repo = "Shourya-Thoota/shuttle";
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const minutes = Number(process.env.WAIT_MINUTES ?? 25);
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(JSON.parse(readFileSync("public/manifest.json", "utf8")).version, version, "The package and the manifest name different versions.");
const notes = readFileSync(".github/RELEASE.md", "utf8");
assert.ok(notes.startsWith(`## 🚀 Shuttle ${version}\n`), `.github/RELEASE.md does not start with the notes for ${version}.`);

const get = (path) => fetch(site + path, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(45000) });
async function live() {
  try {
    const info = await (await get("/api/release")).json();
    return info?.version === version ? info : null;
  } catch {
    return null;
  }
}
// The website often needs a few minutes more than this repository.
let info = await live();
for (const end = Date.now() + minutes * 60000; !info && Date.now() < end; info = await live())
  await new Promise((done) => setTimeout(done, 20000));
assert.ok(info, `The website does not offer ${version}.`);

async function download(name, digest) {
  assert.match(digest, /^[a-f0-9]{64}$/);
  const res = await get("/downloads/" + name);
  assert.equal(res.status, 200, name);
  const data = Buffer.from(await res.arrayBuffer());
  assert.equal(createHash("sha256").update(data).digest("hex"), digest, name + " does not match its checksum.");
  return data;
}
// Name and hash of each file. A ZIP can differ in its compression and still hold the same files.
const list = (zip) => JSON.parse(execFileSync("python3", ["-I", "-c",
  "import hashlib,io,json,sys,zipfile\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\nassert len(set(z.namelist()))==len(z.namelist())\nprint(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist()}))",
], { input: zip, maxBuffer: 64e6 }).toString());
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((name) => a[name] !== b[name]);

const file = `shuttle-${version}.zip`, sourceFile = `shuttle-${version}-source.zip`;
const extension = list(await download(file, info.digest));
const built = differ(extension, list(readFileSync(file)));
const code = Object.fromEntries(execFileSync("git", ["ls-files", "-z"], { maxBuffer: 64e6 }).toString().split("\0").filter(Boolean)
  .map((name) => [name, existsSync(name) ? createHash("sha256").update(readFileSync(name)).digest("hex") : ""]));
const changed = differ(list(await download(sourceFile, info.sourceDigest)), code);

const answer = await fetch(`https://api.github.com/repos/${repo}/releases/tags/v${version}`, {
  headers: { Accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN ? { Authorization: "Bearer " + process.env.GITHUB_TOKEN } : {}) },
});
assert.ok([200, 404].includes(answer.status), "GitHub did not say whether this release exists: " + answer.status);
const released = answer.status === 200;
console.log(`${file}: ${built.length ? "differs from this code in " + built.slice(0, 10).join(", ") : "built from this code"}`);
console.log(`${sourceFile}: ${changed.length ? "differs from this code in " + changed.slice(0, 10).join(", ") : "is this code"}`);
// Text can change after a release. Before one, everything must match.
if (!released) assert.ok(!built.length && !changed.length, "The website and this code differ. Nothing was published.");
console.log(released ? `v${version} already has a release. Nothing to do.` : `v${version} is ready to publish.`);
if (process.env.GITHUB_OUTPUT)
  appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\nreleased=${released}\ndigest=${info.digest}\nsource=${info.sourceDigest}\n`);
