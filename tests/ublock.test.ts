import fs from "node:fs";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { chosen, compileNetwork, toBuckets } from "../src/compile.js";
import { mark, marks } from "../src/buckets.js";
import { ublockLists } from "../src/lists.js";
import { siteFilters, wideKey } from "../src/page";
import { placed, standInFor, tier } from "../src/rules.js";
import { withoutFirm } from "../src/engine";
import { compileSets, environment } from "../ublock/compile.mjs";
import { packScripts } from "../ublock/scripts.mjs";
import { utils } from "../ublock/js/static-filtering-parser.js";
import type * as Live from "../src/live";

vi.stubGlobal("chrome", { storage: { local: {}, session: { get: async () => ({}) } }, runtime: { getURL: (x: string) => x } });
const { difference, isListOn }: typeof Live = await import("../src/live");
vi.unstubAllGlobals();

const compile = async (text: string, trusted = true) =>
  (await compileSets([{ id: "ads", core: true, lists: [{ id: "test", text, trusted }] }], { endings: ["com", "de"], regexOk: () => true })).sets[0];

/** Run packed scripts the way Chrome does, as if a page of this address opened. */
async function visit(filters: string, address: string, page: Record<string, unknown> = {}) {
  const { files } = await packScripts((await compile(filters)).scripts, "test");
  const url = new URL(address);
  const window: any = {
    console, setTimeout, clearTimeout, URL, TextDecoder, TextEncoder, Event, EventTarget, Request, Response, structuredClone,
    XMLHttpRequest: class { open() {} send() {} }, fetch: async () => {}, ...page,
    location: { origin: url.origin, href: url.href, hostname: url.hostname, pathname: url.pathname, ancestorOrigins: [] },
    addEventListener() {}, removeEventListener() {},
  };
  window.document = { location: window.location, readyState: "loading", addEventListener() {}, currentScript: null };
  window.origin = url.origin;
  const context = vm.createContext(window);
  vm.runInContext("self = window = globalThis", context);
  for (const { world, code } of files) if (world === "MAIN") vm.runInContext(code, context);
  return (code: string) => JSON.parse(vm.runInContext("JSON.stringify(" + code + ") ?? 'null'", context));
}

describe("The compiler of uBlock Origin", () => {
  it("gives each kind of filter its own step, so exceptions and site choices work", async () => {
    const { rules } = await compile("||ads.test^\n@@||ads.test/ok^\n||ads.test/firm^$important\n||ads.test/a.js$script,redirect=noopjs\n||shop.test^$removeparam=gclid");
    const at = (set: number) => Object.fromEntries(rules.map((r: any) => placed(r, set)).map((r: any) => [(r.condition.requestDomains || [r.condition.urlFilter])[0] + ":" + r.action.type + (r.action.redirect?.transform ? "+" : ""), r.priority]));
    const steps = Object.values(at(tier.ads)) as number[];
    expect(Math.min(...steps)).toBe(tier.change);
    expect(steps).toContain(tier.ads);
    expect(steps).toContain(tier.exception);
    expect(steps.some((x) => x >= tier.important && x < tier.siteTrackersOff)).toBe(true);
    // Blocked ads and their replacements stay under the step that a site choice uses.
    for (const step of steps.filter((x) => x < tier.exception)) expect(step).toBeLessThan(tier.siteAdsOff);
    const trackers = Object.values(at(tier.trackers)) as number[];
    for (const step of trackers.filter((x) => x !== tier.change && x !== tier.exception)) expect(step).toBeGreaterThan(tier.siteAdsOff);
    for (const step of trackers) expect(step).toBeLessThan(tier.siteTrackersOff);
  });
  it("writes out brand endings and refuses trusted scripts from other authors", async () => {
    const { rules } = await compile("||ads.test^$domain=brand.*");
    expect(rules[0].condition.initiatorDomains).toEqual(["brand.com", "brand.de"]);
    const filter = "site.test##+js(trusted-set, x, json:1)";
    expect((await compile(filter)).scripts).toHaveLength(1);
    expect((await packScripts((await compile(filter, false)).scripts, "test")).files).toHaveLength(0);
  });
  it("edits an answer in the page when Chrome cannot edit it on the way", async () => {
    const { scripts } = await compile('||a.test/api/get?$xhr,1p,replace=/"ads"/"none"/\n||a.test/x.js$script,1p,replace=/a/b/');
    expect(scripts.map((x: any) => [x.args, x.matches])).toEqual(["fetch", "xhr"].map((x) => [["trusted-replace-" + x + "-response", '/"ads"/', '"none"', "/\\/api\\/get\\?/"], ["a.test"]]));
  });
  it("chooses the same lines as uBlock Origin for this browser", () => {
    const clean = (text: string) => text.split(/\r?\n/).filter((x) => x && !x.startsWith("!#")).join("\n");
    for (const { id } of ublockLists) {
      const text = fs.readFileSync("filters/ublock/" + id + ".txt", "utf8");
      expect(clean(chosen(text)) === clean(utils.preparser.prune(text, environment)), id).toBe(true);
    }
  });
  it("answers every replacement name in the lists with a packaged file", () => {
    for (const name of ["noopjs", "nooptext", "1x1.gif", "google-ima.js", "googletagservices_gpt.js:10", "abp-resource:blank-mp3", "noopvmap-1.0"])
      expect(fs.existsSync("ublock" + standInFor(name)), name).toBe(true);
    expect(standInFor("constructor")).toBe("");
  });
});

describe("Page scripts", () => {
  const youtube = fs.readFileSync("filters/ublock/ublock.txt", "utf8").split("\n").filter((x) => /youtube\.com/.test(x)).join("\n");
  const video = { videoDetails: { title: "adPlacements" }, streamingData: { x: 1 }, adPlacements: [1], adSlots: [2], playerAds: [3] };
  it("takes the ad schedule out of the first video on YouTube", async () => {
    const read = await visit(youtube, "https://www.youtube.com/watch?v=1", { made: JSON.stringify(video) });
    read("(window.ytInitialPlayerResponse = JSON.parse(made), 1)");
    expect(read("ytInitialPlayerResponse")).toEqual({ videoDetails: video.videoDetails, streamingData: video.streamingData });
  });
  it("leaves other sites alone", async () => {
    const read = await visit(youtube, "https://notyoutube.com/", { made: JSON.stringify(video) });
    read("(window.ytInitialPlayerResponse = JSON.parse(made), 1)");
    expect(read("ytInitialPlayerResponse")).toEqual(video);
  });
  it("finds a site by its parent, brand name or pattern, and obeys exceptions", async () => {
    const filters = "a.test,brand.*##+js(set, hit, true)\nok.a.test#@#+js(set, hit, true)\n/^num\\d+\\.test$/##+js(set, hit, true)";
    const hit = async (host: string) => (await visit(filters, "https://" + host + "/"))("window.hit");
    for (const host of ["a.test", "www.a.test", "brand.co.uk", "x.brand.com", "num12.test"]) expect(await hit(host), host).toBe(true);
    for (const host of ["ok.a.test", "b.test", "nota.test", "numx.test"]) expect(await hit(host), host).toBe(null);
  });
  it("never turns a lone exception into a script for every site", async () => {
    expect((await packScripts((await compile("a.test#@#+js(set, hit, true)")).scripts, "test")).files).toHaveLength(0);
  });
});

describe("Page filters", () => {
  it("keeps a parsed filter apart, and lets an exception take it back", async () => {
    const { hiding } = await compile("news.test##.card:has-text(Sponsored):upward(1)\nok.news.test#@#.card:has-text(Sponsored):upward(1)");
    const sites: Record<string, string> = {};
    for (const [host, value] of hiding.sites) sites[host] = sites[host] ? sites[host] + "\n" + value : value;
    const data = toBuckets([sites]);
    expect(siteFilters(data, "www.news.test").tasks).toMatchObject([{ selector: ".card", tasks: [["has-text", "Sponsored"], ["upward", 1]] }]);
    expect(siteFilters(data, "ok.news.test").tasks).toEqual([]);
  });
  it("reads a filter for a host pattern or a path on that host only", () => {
    const data = { [wideKey]: [["^num\\d+\\.test$", "", ".a"], ["(?:^|\\.)b\\.test$", "^/news", ".b"], ["(?:^|\\.)b\\.test$", "", ".c", 1]] };
    expect(siteFilters(data, "num1.test", true, "/").hide).toEqual([".a"]);
    expect(siteFilters(data, "www.b.test", true, "/news/1").hide).toEqual([".b", ".c"]);
    expect(siteFilters(data, "www.b.test", false, "/").hide).toEqual([]);
  });
});

describe("Updates and site choices", () => {
  it("does not free a host that another list still blocks", () => {
    const base = Array.from({ length: 40 }, (_, i) => "||ads" + i + ".test^");
    const next = difference(base.slice(2).join("\n"), marks(base), ["ads0.test", "ads1.test"], marks([]), tier.ads, [marks(["||ads0.test^$third-party"])]);
    expect(next.rules).toHaveLength(1);
    expect(next.rules[0]).toMatchObject({ action: { type: "allow" }, condition: { requestDomains: ["ads1.test"] } });
  });
  it("warns about a scam page that a fresh list names, before the page loads", () => {
    const next = difference("||scam.test^$document\n||scam.test/x.js$script", marks([]), [], marks([]), tier.malvertising);
    expect(next.harmful).toMatchObject([{ action: { redirect: { extensionPath: "/blocked.html?listed" } }, condition: { requestDomains: ["scam.test"], resourceTypes: ["main_frame"] } }]);
    expect(next.rules.every((r) => !r.condition.resourceTypes?.includes("main_frame" as never))).toBe(true);
    expect(compileNetwork("||scam.test^$document", tier.ads).block).toEqual([]);
  });
  it("knows which switch a list belongs to", () => {
    const s = { categories: ["ads"], lists: ["cookies"] } as never;
    expect(["easylist", "ublock", "easyprivacy", "ublock-privacy", "ublock-cookies", "ublock-overlays"].map((id) => isListOn(s, id))).toEqual([true, true, false, false, true, false]);
  });
  it("takes an important ad filter back on a site without ad blocking, and nowhere else", () => {
    const firm = [{ urlFilter: "/ad.js" }, { urlFilter: "/b.js", initiatorDomains: ["news.test", "far.test"] }, { urlFilter: "/c.js", initiatorDomains: ["far.test"] }] as never;
    const rules = withoutFirm(["www.news.test"], firm, true);
    expect(rules.map((r) => r.condition)).toEqual([{ urlFilter: "/ad.js", topDomains: ["www.news.test"] }, { urlFilter: "/b.js", initiatorDomains: ["www.news.test"] }]);
    expect(rules.every((r) => r.priority! > tier.important && r.priority! < tier.siteTrackersOff)).toBe(true);
    expect(withoutFirm([], firm)).toEqual([]);
  });
  it("marks a line the same way in the build and in the browser", () => {
    expect(marks(["||a.test^"])).toEqual(new Uint32Array([mark("||a.test^")]));
  });
});
