import { describe, expect, it, vi } from "vitest";
import {
  change,effective,
  defaults,
  migrate,
  hostname,
  hostFromEntry,
  covers,
} from "../src/state";
import { plan, reconcile } from "../src/engine";
import { categories, network, tier } from "../src/rules";
import { MAX_FILTER_TEXT } from "../src/filters";
import { fixed } from "../src/fixed.js";
import manifest from "../public/manifest.json";
import fs from "node:fs";
describe("Preferences", () => {
  it("migrates partial historical settings", () =>
    expect(migrate({ on: false })).toMatchObject({
      on: false,
      theme: "system",
      schema: 1,
    }));
  it.each([
    "com",
    "github.io",
    "*.example.com",
    "a.test/path",
    "https://good.test",
    "-bad.test",
  ])("rejects unsafe hostname %s", (h) => expect(() => hostname(h)).toThrow());
  it("keeps only the hostname of a pasted website URL", () => {
    expect(
      hostFromEntry("https://SHOP.example.com:8443/news?private=1#section"),
    ).toBe("shop.example.com");
    expect(() => hostFromEntry("https://me:pass@shop.example.com")).toThrow();
  });
  it("preserves existing rules when an edit would overwrite another hostname", () => {
    const s = migrate({ trusted: ["first.test", "second.test"] });
    expect(() =>
      change(s, {
        kind: "trusted",
        old: "first.test",
        host: "second.test",
        value: true,
      }),
    ).toThrow("already exists");
    expect(s.trusted).toHaveLength(2);
  });
  it("canonically scopes a hostname", () => {
    expect(hostname(" NEWS.Example.com. ")).toBe("news.example.com");
    expect(covers("news.example.com", "x.news.example.com")).toBe(true);
    expect(covers("news.example.com", "badnews.example.com")).toBe(false);
  });
  it("preserves site exceptions across power transitions", () => {
    const s = change(defaults, {
      kind: "trusted",
      host: "news.test",
      value: true,
    });
    expect(change(s, { kind: "power", value: false }).trusted).toEqual([
      "news.test",
    ]);
  });
  it("edits an exception atomically", () => {
    const s = migrate({ trusted: ["old.test"] });
    expect(
      change(s, {
        kind: "trusted",
        old: "old.test",
        host: "new.test",
        value: true,
      }).trusted,
    ).toEqual(["new.test"]);
  });
  it("validates and resets custom filters", () => {
    expect(
      change(defaults, { kind: "myFilters", value: "||ad.test^" }).myFilters,
    ).toBe("||ad.test^");
    expect(() =>
      change(defaults, {
        kind: "myFilters",
        value: "x".repeat(MAX_FILTER_TEXT + 1),
      }),
    ).toThrow("100 KB");
    const reset = change(
      migrate({
        trusted: ["news.test"],
        myFilters: "||ad.test^",
        theme: "dark",
        revision: "abc",
      }),
      { kind: "reset" },
    );
    expect(reset.trusted).toEqual([]);
    expect(reset.myFilters).toBe("");
    expect(reset.theme).toBe("system");
    expect(reset.revision).toBe("abc");
    expect(reset.on).toBe(true);
  });
  it("only logs an opted-in change without the hostname and supports clear", () => {
    const s = change(migrate({ logging: true }), {
      kind: "trusted",
      host: "private.test",
      value: true,
    });
    expect(s.history[0]).not.toContain("private");
    expect(change(s, { kind: "clear" }).history).toEqual([]);
  });
});
describe("Chrome rule installation", () => {
  it("off removes all network rules and preserves user preferences", () => {
    const s = migrate({ on: false, trusted: ["news.test"], lists: ["cookies"] });
    expect(plan(s)).toEqual({ enabled: [], dynamic: [] });
    expect(s.trusted).toHaveLength(1);
  });
  it("installs My filters and removes them when protection is off", () => {
    const s = migrate({
      myFilters: "||ad.test^\n@@||ok.test^\nexample.com##.sponsor",
    });
    const mine = plan(s).dynamic.filter((rule) => rule.id >= 70_000);
    expect(mine).toHaveLength(2);
    expect(mine[0]).toMatchObject({
      id: 70_000,
      priority: tier.myBlock,
      action: { type: "block" },
    });
    expect(mine[1]).toMatchObject({
      id: 70_001,
      priority: tier.myAllow,
      action: { type: "allow" },
    });
    expect(
      plan(change(s, { kind: "power", value: false })).dynamic,
    ).toEqual([]);
  });
  it("lets a custom allow rule win over a My filters block", () => {
    const rules = plan(
      migrate({
        myFilters: "||ad.test^",
        custom: [{ host: "ad.test", allow: true }],
      }),
    ).dynamic;
    const mine = rules.find((rule) => rule.id === 70_000)!;
    const allow = rules.find((rule) => rule.id === 42_000)!;
    expect(allow.priority).toBeGreaterThan(mine.priority!);
    expect(allow.action.type).toBe("allow");
  });
  it("protects a trusted top frame over custom and bundled rules", () => {
    const { dynamic } = plan(
      migrate({
        trusted: ["news.test"],
        custom: [{ host: "ad.test", allow: false }],
      }),
    );
    const site = dynamic.find((r) => r.id === 50000)!;
    expect(site.condition.topDomains).toEqual(["news.test"]);
    expect(site.priority).toBe(Math.max(...dynamic.map((r) => r.priority!)));
  });
  it("starts new profiles in Strict, preserves earlier choices and respects pause", () => {
    expect(plan(defaults).enabled).toContain("strict");
    // The two sets without a switch always come back.
    expect(migrate({ categories: ["ads", "trackers"] }).categories).toEqual(
      categories.filter((c) => ["ads", "trackers", "compatibility", "malvertising"].includes(c)),
    );
    const strict = change(defaults, {
      kind: "category",
      name: "strict",
      value: true,
    });
    expect(plan(strict).enabled).toContain("strict");
    expect(
      plan(change(strict, { kind: "power", value: false })).enabled,
    ).toEqual([]);
  });
  it("ships a Chrome Web Store safe manifest", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).not.toContain("debugger");
    expect(manifest.minimum_chrome_version).toBe("128");
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.description.length).toBeLessThanOrEqual(132);
    expect(manifest.icons["128"]).toBe("icon128.png");
  });
  it("generates every manifest ruleset with valid unique IDs", () => {
    let total = 0;
    for (const id of network) {
      const list = JSON.parse(fs.readFileSync("public/rules/" + id + ".json", "utf8"));
      expect(new Set(list.map((q: any) => q.id)).size).toBe(list.length);
      expect(list.length).toBeGreaterThan(0);
      total += list.length;
      // Every reviewed host must survive the merge, by name or through a parent.
      const hosts = new Set(list.flatMap((q: any) => (q.condition.urlFilter ? [] : q.condition.requestDomains || [])));
      for (const e of fixed as any[]) {
        if (e.category !== id || e.path || e.urlFilter) continue;
        for (const host of e.domains || [e.host])
          expect(host.split(".").some((_: string, i: number, all: string[]) => hosts.has(all.slice(i).join("."))), host).toBe(true);
      }
    }
    expect(total).toBeLessThan(30000);
  });
  it("propagates Chrome installation failure", async () => {
    const mock = {
      getEnabledRulesets: async () => [],
      getDynamicRules: async () => [],
      updateEnabledRulesets: vi.fn().mockRejectedValue(Error("quota")),
    };
    await expect(reconcile(defaults, mock as any)).rejects.toThrow("quota");
  });
  it("writes nothing when Chrome already has the right rules, and only the difference otherwise", async () => {
    const chosen = migrate({ websiteRules: { "a.test": { level: "Off", trackers: false, analysis: true } } });
    const goal = plan(chosen);
    const [first, ...kept] = goal.dynamic;
    expect(kept.length).toBeGreaterThan(0);
    let dynamic: any[] = goal.dynamic;
    const mock = {
      getEnabledRulesets: async () => goal.enabled,
      getDynamicRules: async () => dynamic,
      updateEnabledRulesets: vi.fn(),
      updateDynamicRules: vi.fn(async ({ removeRuleIds, addRules }: any) => {
        dynamic = [...dynamic.filter((r) => !removeRuleIds.includes(r.id)), ...addRules];
      }),
    };
    await reconcile(chosen, mock as any);
    expect(mock.updateDynamicRules).not.toHaveBeenCalled();
    dynamic = [...kept, { id: 99, priority: 1, action: { type: "block" }, condition: {} }];
    await reconcile(chosen, mock as any);
    expect(mock.updateDynamicRules).toHaveBeenCalledWith({ removeRuleIds: [99], addRules: [first] });
    expect(mock.updateEnabledRulesets).not.toHaveBeenCalled();
  });
  it("rejects a falsely acknowledged Chrome update", async () => {
    const mock = {
      getEnabledRulesets: async () => [],
      updateEnabledRulesets: async () => {},
      getDynamicRules: async () => [],
      updateDynamicRules: async () => {},
    };
    await expect(reconcile(defaults, mock as any)).rejects.toThrow("confirm");
  });
});
describe("Filter lists and site controls", () => {
  it("turns optional lists on and off by name only", () => {
    const s = change(defaults, { kind: "list", name: "cookies", value: true });
    expect(plan(s).enabled).toContain("list-cookies");
    expect(change(s, { kind: "list", name: "cookies", value: false }).lists).toEqual([]);
    expect(() => change(s, { kind: "list", name: "constructor", value: true })).toThrow();
  });
  it("keeps Cookie Notices independent from ad intensity", () => {
    const own = change(defaults, { kind: "list", name: "social", value: true });
    const high = change(own, { kind: "adLevel", value: "High" });
    expect(high.lists).toEqual(["overlays", "social"]);
    const notices=change(high,{kind:"list",name:"cookies",value:true});
    for(const m of [{kind:"adLevel",value:"Low"},{kind:"group",name:"ads",value:false},{kind:"adPause",value:10}]){
      expect(plan(effective(change(notices,m))).enabled).toContain("list-cookies");
    }
    expect(plan(effective(change(notices,{kind:"list",name:"cookies",value:false}))).enabled).toContain("ads");
    expect(change(high, { kind: "adLevel", value: "Medium" }).lists).toEqual(["social"]);
  });
  it("keeps regional lists after a reset and removes the rest", () =>
    expect(change(migrate({ lists: ["cookies", "region-de"], badge: false }), { kind: "reset" })).toMatchObject({ lists: ["region-de"], badge: true }));
  it("accepts secure list addresses only, once each", () => {
    const add = (url: string, s = defaults) => change(s, { kind: "source", url });
    for (const url of ["http://lists.test/a.txt", "file:///etc/hosts", "https://me:secret@lists.test/a.txt", "javascript:1", ""])
      expect(() => add(url), url).toThrow();
    const s = add("https://lists.test/a.txt", add("https://lists.test/a.txt"));
    expect(s.sources).toEqual([{ url: "https://lists.test/a.txt", title: "lists.test", on: true }]);
    expect(change(s, { kind: "source", url: "https://lists.test/a.txt", value: false }).sources).toEqual([]);
    let full = defaults;
    for (let i = 0; i < 10; i++) full = add("https://lists.test/" + i, full);
    expect(() => add("https://lists.test/more", full)).toThrow("10");
  });
  it("adds one valid filter line and removes exactly that line", () => {
    const s = change(migrate({ myFilters: "a.test##.x" }), { kind: "addFilter", value: "news.test##.promo" });
    expect(s.myFilters.trim().split("\n")).toEqual(["a.test##.x", "news.test##.promo"]);
    expect(change(s, { kind: "addFilter", value: "news.test##.promo" }).myFilters).toBe(s.myFilters);
    expect(change(s, { kind: "removeFilter", value: "news.test##.promo" }).myFilters.trim()).toBe("a.test##.x");
    for (const value of ["", "! note", "a.test##.x\nb.test##.y", "news.test##{}"]) expect(() => change(s, { kind: "addFilter", value }), value).toThrow();
  });
  it("limits a site control to its site and forgets an empty rule", () => {
    const set = (value: boolean, s = defaults, name = "frames") => change(s, { kind: "siteSwitch", host: "www.news.test", name, value });
    const on = set(true), rule = plan(on).dynamic.find((r) => r.id === 52003)!;
    expect(rule).toMatchObject({ action: { type: "block" }, condition: { topDomains: ["news.test"], domainType: "thirdParty", resourceTypes: ["sub_frame"] } });
    expect(set(false, on).websiteRules).toEqual({});
    expect(() => set(true, defaults, "everything")).toThrow();
    // It beats every list. A host that the user allows by name still loads.
    expect(rule.priority).toBeGreaterThan(tier.malvertising);
    const all = plan(migrate({ ...on, trusted: ["news.test"], custom: [{ host: "cdn.test", allow: true }] })).dynamic;
    expect(rule.priority).toBeLessThan(all.find((r) => r.id === 42000)!.priority!);
    expect(rule.priority).toBeLessThan(all.find((r) => r.id === 50000)!.priority!);
  });
  it("cleans addresses but never a signed one", () => {
    const rules = plan(defaults).dynamic, clean = rules.find((r) => r.id === 60050)!;
    expect(clean.action.redirect!.transform!.queryTransform!.removeParams).toContain("utm_source");
    const signed = rules.filter((r) => r.id >= 60070 && r.id < 60200);
    expect(signed.length).toBeGreaterThan(3);
    for (const r of signed) expect(r.priority).toBeGreaterThan(clean.priority!);
    expect(plan(change(defaults, { kind: "linkCleaner", value: false })).dynamic.some((r) => r.id === 60050)).toBe(false);
  });
  it("sends the do-not-sell signal only while the switch is on", () => {
    expect(plan(defaults).dynamic.find((r) => r.id === 60060)!.action.requestHeaders).toEqual([{ header: "Sec-GPC", operation: "set", value: "1" }]);
    expect(plan(change(defaults, { kind: "signals", value: false })).dynamic.some((r) => r.id === 60060)).toBe(false);
  });
  it("drops settings that no longer exist", () =>
    expect(migrate({ dataSaver: true, efficiency: true, subset: [1], lists: ["cookies", "gone"] } as any)).toEqual(migrate({ lists: ["cookies"] })));
});
