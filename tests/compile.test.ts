import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { compileCosmetic, compileNetwork, joinGeneric, mergeRules, packPopups, pageValue, parseNetwork, plainLines, pruneHosts, toBuckets, tokenOf } from "../src/compile.js";
import { bucketKey, bucketOf, hostKeys, hasMark, inTable, mark, marks, tokenSlot } from "../src/buckets.js";
import { ownSelectors, siteFilters, siteLevel, splitSelector } from "../src/page";
import { plan } from "../src/engine";
import { standInRules, tier } from "../src/rules.js";
import { defaults, migrate } from "../src/state";
import { listed } from "../src/survey";
import type * as Live from "../src/live";
import type * as Popups from "../src/popups";

// These two files read browser storage as they load.
vi.stubGlobal("chrome", { storage: { local: {}, session: { get: async () => ({}) } }, runtime: { getURL: (x: string) => x } });
const { difference }: typeof Live = await import("../src/live");
const { isPopupAd }: typeof Popups = await import("../src/popups");
vi.unstubAllGlobals();
// Node has no CSS object. Listed names need no escapes beyond this.
vi.stubGlobal("CSS", { escape: (x: string) => x.replace(/[^\w-]/g, "\\$&") });
const text = fs.readFileSync("filters/easylist.txt", "utf8");
const from = (lines: string) => compileNetwork(lines, tier.ads);

describe("Network compiler", () => {
  it("translates options that Chrome supports", () => {
    expect(parseNetwork("||ads.test^$third-party,script,domain=a.test|~b.a.test")).toEqual({
      allow: false,
      action: { type: "block" },
      condition: { domainType: "thirdParty", initiatorDomains: ["a.test"], excludedInitiatorDomains: ["b.a.test"], resourceTypes: ["script"], requestDomains: ["ads.test"] },
    });
    expect(parseNetwork("/banner/*$~image")!.condition!.resourceTypes).not.toContain("image");
    expect(parseNetwork("@@||shop.test^$document")!.action!.type).toBe("allowAllRequests");
    expect(parseNetwork("$websocket,domain=a.test")!.condition).toEqual({ initiatorDomains: ["a.test"], resourceTypes: ["websocket"] });
  });
  it("never widens a filter it cannot express", () => {
    for (const line of [
      "||a.test^$unknown", "$third-party",
      "/ads$domain=google.*", "a|b", "||*ads",
    ])
      expect(parseNetwork(line), line).toBeNull();
    expect(parseNetwork("/(a)(?=b)/$script", () => false)).toBeNull();
  });
  it("merges hosts, drops covered subdomains and keeps different limits apart", () => {
    const rules = mergeRules(from("||a.test^\n||x.a.test^\n||b.test^\n||b.test^$third-party\n||c.test^$image\n||d.test^$image").block);
    expect(rules).toHaveLength(2);
    expect(rules.map((r) => r.condition.requestDomains)).toEqual([["a.test", "b.test"], ["c.test", "d.test"]]);
    expect(pruneHosts(["a.test", "ba.test", "x.y.a.test"])).toEqual(["a.test", "ba.test"]);
  });
  it("does not join a filter for some sites with the same filter for every site", () => {
    const rules = mergeRules(from("/ad.js$domain=a.test\n/ad.js$domain=b.test\n/ad.js").block);
    expect(rules.map((r) => r.condition.initiatorDomains).sort()).toEqual([["a.test", "b.test"], undefined]);
  });
  it("matches exactly the same requests before and after the merge", () => {
    const { block } = from(text);
    const merged = mergeRules(block);
    const parents = (host: string) => host.split(".").map((_, i, all) => all.slice(i).join("."));
    const index = (rules: any[]) =>
      rules.filter((r) => r.condition.requestDomains && !r.condition.initiatorDomains && !r.condition.excludedInitiatorDomains)
        .map((r) => ({ hosts: new Set<string>(r.condition.requestDomains), party: r.condition.domainType, types: r.condition.resourceTypes }));
    const hosts = block.flatMap((r) => r.condition.requestDomains || []);
    const probes = hosts.filter((_, i) => i % 97 === 0).flatMap((h) => [h, "sub." + h, "not" + h]);
    // Join the raw one-host rules by limit first, so this check stays fast and independent of mergeRules.
    const raw = new Map<string, any>();
    for (const r of index(block)) {
      const key = r.party + "|" + r.types;
      if (!raw.has(key)) raw.set(key, { ...r, hosts: new Set() });
      for (const h of r.hosts) raw.get(key).hosts.add(h);
    }
    const hit = (rules: any[], names: string[], party: string, type: string) =>
      rules.some((r) => (!r.party || r.party === party) && (!r.types || r.types.includes(type)) && names.some((x) => r.hosts.has(x)));
    const before = [...raw.values()], after = index(merged);
    let blocked = 0;
    for (const host of probes) {
      const names = parents(host);
      for (const party of ["thirdParty", "firstParty"])
        for (const type of ["script", "image", "sub_frame"]) {
          const want = hit(before, names, party, type);
          if (want) blocked++;
          if (hit(after, names, party, type) !== want) throw Error([host, party, type, want].join(" "));
        }
    }
    expect(blocked).toBeGreaterThan(1000);
  }, 30_000);
});

describe("Page filter index", () => {
  const { generic, sites } = compileCosmetic(
    [
      "##.ad-one\n###ad-two\n##.x > .ad-three\n##a[href^=\"https://ads.test/\"]\n##a[href^=\"https://open.test\"]\n~quiet.test##.ad-four",
      "news.test,brand.*##.promo\nnews.test#@#.ad-one\nnews.test#?#.card:has-text(Sponsored)\nnews.test#?#.a:xpath(//b)",
    ],
    [{ page: "generic", pattern: "||calm.test^" }],
  );
  const site = (host: string) =>
    siteFilters(toBuckets([sites]), host);
  it("sorts filters into lookups by name, key and site", () => {
    expect(listed(generic.names, ".ad-one")).toEqual([".ad-one"]);
    expect(listed(generic.names, ".ad-four")).toEqual([".ad-four"]);
    expect(listed(generic.names, "#ad-two")).toEqual(["#ad-two"]);
    expect(listed(generic.names, "#ad-one")).toEqual([]);
    expect(listed(generic.names, ".ad-three")).toEqual([".x > .ad-three"]);
    expect(listed(generic.names, "@ads.test")).toEqual(['a[href^="https://ads.test/"]']);
    // Without the slash the host could be longer, so no exact lookup is possible.
    expect(generic.loose).toBe('a[href^="https://open.test"]');
  });
  it("applies a site entry to its subdomains, exceptions and brand endings only", () => {
    expect(site("www.news.test")).toMatchObject({ hide: [".promo"], steps: [".a:xpath(//b)", ".card:has-text(Sponsored)"], generic: true });
    expect(site("www.news.test").except.has(".ad-one")).toBe(true);
    expect(site("quiet.test").except.has(".ad-four")).toBe(true);
    for (const host of ["brand.com", "www.brand.co.uk"]) expect(site(host).hide).toEqual([".promo"]);
    expect(site("notnews.test").hide).toEqual([]);
    expect(site("calm.test").generic).toBe(false);
  });
  it("finds every shipped name, and nothing else, without a table", () => {
    const { names, bits } = compileCosmetic([text]).generic;
    const tokens = names.trim().split("\n").map((x) => x.split("\t")[0]);
    expect(tokens.length).toBeGreaterThan(12000);
    for (const token of tokens)
      if (!listed(names, token).length || !inTable(bits, tokenSlot(token))) throw Error(token);
    const known = new Set(tokens);
    for (const token of ["", ".", ".a", "#header", ".zzzz", ".Ad", tokens[0].slice(0, -1), tokens.at(-1) + "x"])
      expect(listed(names, token).length > 0, token).toBe(known.has(token));
    // The table must reject most unlisted names, or it saves no work.
    const passed = Array.from({ length: 5000 }, (_, i) => inTable(bits, tokenSlot(".item-" + i))).filter(Boolean);
    expect(passed.length).toBeLessThan(1000);
  });
  it("chooses a name that every match must have", () => {
    expect(tokenOf(".a > .b[data-x='.c']")).toBe(".b");
    expect(tokenOf("div:not(.keep)")).toBe("");
    expect(tokenOf(".md\\:w-1 > p")).toBe(".md:w-1");
  });
  it("splits only outer commas and shares one bucket rule with the build", () => {
    expect(splitSelector('.a, .b:is(.c, .d), [x="1,2"]')).toEqual([".a", ".b:is(.c, .d)", '[x="1,2"]']);
    expect(bucketKey("news.test")).toBe("hide:" + bucketOf("news.test").toString(16).padStart(2, "0"));
    expect(hostKeys("a.b.co.uk")).toContain("b.*");
  });
});

describe("Lists from other people", () => {
  it("writes page filters as plain CSS, a style or steps, and refuses the rest", () => {
    expect(pageValue(".a:has(> .b)")).toBe(".a:has(> .b)");
    expect(pageValue(".a:style(color: red)")).toBe("$.a\tcolor: red");
    expect(pageValue(".a:has-text(Ad):upward(2)")).toBe("?.a:has-text(Ad):upward(2)");
    for (const bad of [".a:has-text(", ".a[b='c]", ".a:has(.b))", ".a:style(background: url(https://x.test/a))"]) expect(pageValue(bad), bad).toBe("");
  });
  it("reads a hosts file and leaves filter lines alone", () => {
    expect(plainLines("# title\n127.0.0.1 localhost\n0.0.0.0 ads.test # note\nTRACK.test\n0.0.0.0 0.0.0.0\nnews.test##.x\n! note\n||a.test^\n\n||a.test^"))
      .toEqual(["||ads.test^", "||track.test^", "news.test##.x", "||a.test^"]);
  });
  it("joins generic lookups without losing a selector", () => {
    const make = (lines: string) => compileCosmetic([lines]).generic;
    const both = joinGeneric([make("##.ad-one\n##.x > .ad-two"), make("##.y > .ad-two\n##div[data-ad]")]);
    expect(listed(both.names, ".ad-two").sort()).toEqual([".x > .ad-two", ".y > .ad-two"]);
    expect(listed(both.names, ".ad-one")).toEqual([".ad-one"]);
    expect(both.loose).toBe("div[data-ad]");
  });
  it("compiles only what changed and gives back hosts that the authors removed", () => {
    const base = Array.from({ length: 40 }, (_, i) => "||ads" + i + ".test^");
    const known = marks(base), hosts = base.map((x) => x.slice(2, -1)), none = marks([]);
    const next = difference([...base.slice(2), "||fresh.test^", "news.test##.fresh"].join("\n"), known, hosts, marks(["ads1.test"]), tier.ads);
    // ads1.test is also on Shuttle's own list, so it stays blocked.
    expect(next.rules[0]).toMatchObject({ action: { type: "allow" }, condition: { requestDomains: ["ads0.test"] } });
    expect(next.rules[1]).toMatchObject({ action: { type: "block" }, condition: { requestDomains: ["fresh.test"] } });
    expect(next.rules).toHaveLength(2);
    expect(next.sites["news.test"]).toBe(".fresh");
    expect([next.added, next.removed]).toEqual([2, 1]);
    // An error page or another list must not replace the good one.
    expect(() => difference("<html>Not found</html>", known, hosts, none, tier.ads)).toThrow("very different");
    expect(hasMark(known, mark("||ads7.test^"))).toBe(true);
  });
  it("closes a new tab only when a list or the user names it", () => {
    const sets = [{ hosts: ["ad-tab.test"], rules: [{ allow: 1 as const, host: "ok.ad-tab.test" }, { host: "shop.test", party: 3 as const, from: ["news.test"] }] }];
    const from = "https://www.news.test/";
    expect(isPopupAd("https://x.ad-tab.test/go", from, sets)).toBe(true);
    expect(isPopupAd("https://ok.ad-tab.test/go", from, sets)).toBe(false);
    expect(isPopupAd("https://shop.test/", from, sets)).toBe(true);
    expect(isPopupAd("https://shop.test/", "https://blog.test/", sets)).toBe(false);
    expect(isPopupAd("https://notad-tab.test/", from, sets)).toBe(false);
    expect(isPopupAd("about:blank", from, sets)).toBe(false);
  });
  it("closes a new tab that opens a whole-page ad, and never blocks a visit you start", () => {
    const net = compileNetwork("||landing.test^$document\n@@||fine.landing.test^$document\n||both.test^$document,script", 1);
    expect(net.skipped).toBe(0);
    expect(net.block.map((r) => r.condition.resourceTypes)).toEqual([["script"]]);
    const sets = [packPopups(net.popups)];
    expect(isPopupAd("https://go.landing.test/", "https://news.test/", sets)).toBe(true);
    expect(isPopupAd("https://both.test/", "https://news.test/", sets)).toBe(true);
    expect(isPopupAd("https://news.test/", "https://news.test/", sets)).toBe(false);
  });
});

describe("Site choices", () => {
  const view: any = { ...defaults, myCosmetic: [], myCosmeticExceptions: [] };
  const none = siteFilters({}, "news.test");
  it("lets EasyList exceptions cancel shipped selectors on a site", () => {
    const site = { ...none, except: new Set([".adsbox"]) };
    expect(ownSelectors(view, "news.test", "news.test", none).known).toContain(".adsbox");
    const known = ownSelectors(view, "news.test", "news.test", site).known;
    expect(known).not.toContain(".adsbox");
    expect(known).toContain(".textads");
    expect(ownSelectors(view, "news.test", "news.test", { ...none, generic: false }).known).toEqual([]);
  });
  it("uses the address bar site for frames", () => {
    expect(siteLevel({ ...view, trusted: ["news.test"] }, "www.news.test").enabled).toBe(false);
    expect(siteLevel({ ...view, trusted: ["ads.test"] }, "news.test").enabled).toBe(true);
    expect(siteLevel({ ...view, relaxed: { "news.test": Date.now() + 1e4 } }, "news.test").level).toBe("Off");
  });
  it("orders rules so each site choice switches off its own group only", () => {
    const { dynamic } = plan(migrate({ websiteRules: {
      "a.test": { level: "Off", trackers: true, analysis: true },
      "b.test": { level: "Default", trackers: false, analysis: true },
      "c.test": { level: "Off", trackers: false, analysis: true },
    } }));
    const by = (id: number) => dynamic.find((r) => r.id === id)!;
    expect(by(51000).condition.topDomains).toEqual(["a.test", "c.test"]);
    expect(by(51001).condition.topDomains).toEqual(["b.test", "c.test"]);
    expect(by(51001).condition.excludedRequestDomains!.length).toBeGreaterThan(3000);
    expect(by(51002).condition.topDomains).toEqual(["c.test"]);
    const order = [tier.ads, tier.adsStandIn, tier.siteAdsOff, tier.trackers, tier.trackerStandIn, tier.exception, tier.important, tier.siteTrackersOff, tier.identity, tier.essential, tier.malvertising];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // The user's own choices come after every list.
    expect(tier.malvertising).toBeLessThan(tier.customBlock);
    expect(tier.customBlock).toBeLessThan(tier.customAllow);
  });
  it("answers blocked scripts with packaged files only", () => {
    for (const rule of [...standInRules("ads"), ...standInRules("trackers")]) {
      expect(fs.existsSync("public" + rule.action.redirect.extensionPath)).toBe(true);
      expect(rule.condition).toMatchObject({ domainType: "thirdParty", resourceTypes: ["script"] });
    }
  });
});
