import { describe, expect, it } from "vitest";
import { tier } from "../src/rules.js";
import {
  MAX_NETWORK_FILTERS,
  cosmeticExceptionsFor,
  cosmeticFor,
  parseFilters,
  toDynamicRules,
} from "../src/filters";

const sample = `! My own filters
[Adblock Plus 2.0]
||ads.example.com^
@@||good.example.com^$document
||tracker.example.com^$third-party,script
||img.example.com^$image,domain=site.test|~news.site.test
example.com,~shop.example.com##.ad-box
shop.example.com#@#.ad-box
*##.global-ad
`;
describe("My filters parser", () => {
  it("reads network, exception and cosmetic filters", () => {
    const parsed = parseFilters(sample);
    expect(parsed.problems).toEqual([]);
    expect(parsed.network).toHaveLength(4);
    expect(parsed.network[0]).toMatchObject({
      allow: false,
      condition: { requestDomains: ["ads.example.com"] },
    });
    expect(parsed.network[1]).toMatchObject({
      allow: true,
      action: { type: "allowAllRequests" },
      condition: { requestDomains: ["good.example.com"] },
    });
    expect(parsed.network[2]).toMatchObject({
      condition: { domainType: "thirdParty", resourceTypes: ["script"] },
    });
    expect(parsed.network[3]).toMatchObject({
      condition: { initiatorDomains: ["site.test"], excludedInitiatorDomains: ["news.site.test"], resourceTypes: ["image"] },
    });
    expect(parsed.cosmetic).toHaveLength(2);
    expect(parsed.cosmetic[0]).toMatchObject({
      include: ["example.com"],
      exclude: ["shop.example.com"],
      selector: ".ad-box",
    });
    expect(parsed.cosmetic[1]).toMatchObject({
      include: ["*"],
      selector: ".global-ad",
    });
    expect(parsed.cosmeticExceptions).toHaveLength(1);
  });
  it("applies and removes cosmetic filters per hostname", () => {
    const parsed = parseFilters(sample);
    expect(cosmeticFor("www.example.com", parsed.cosmetic, parsed.cosmeticExceptions)).toContain(
      ".ad-box",
    );
    expect(cosmeticFor("shop.example.com", parsed.cosmetic, parsed.cosmeticExceptions)).not.toContain(
      ".ad-box",
    );
    expect(cosmeticFor("other.test", parsed.cosmetic, parsed.cosmeticExceptions)).toEqual([
      ".global-ad",
    ]);
  });
  it("maps filters to dynamic rules with safe priorities", () => {
    const rules = toDynamicRules(sample);
    expect(rules).toHaveLength(4);
    expect(rules[0]).toMatchObject({
      id: 70_000,
      priority: tier.myBlock,
      action: { type: "block" },
      condition: { requestDomains: ["ads.example.com"] },
    });
    expect(rules[1]).toMatchObject({
      id: 70_001,
      priority: tier.myAllow,
      action: { type: "allowAllRequests" },
      condition: { requestDomains: ["good.example.com"] },
    });
  });
  it("accepts plain CSS child and sibling combinators", () => {
    const parsed = parseFilters("example.com##main > article + .promo ~ .ad");
    expect(parsed.problems).toEqual([]);
    expect(parsed.cosmetic[0].selector).toBe(
      "main > article + .promo ~ .ad",
    );
  });
  it("lets an exception cancel a shipped cosmetic selector", () => {
    const parsed = parseFilters("example.com#@#.shipped-ad");
    const excepted = cosmeticExceptionsFor(
      "www.example.com",
      parsed.cosmeticExceptions,
    );
    expect(excepted.has(".shipped-ad")).toBe(true);
    expect([".shipped-ad", ".other"].filter((s) => !excepted.has(s))).toEqual([
      ".other",
    ]);
  });
  it("supports anchors, wildcards and absolute hosts", () => {
    const parsed = parseFilters(
      "|https://cdn.test/ads/*|\n||example.com/path/*\nexample.com\n",
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.network.map((rule) => rule.condition.urlFilter)).toEqual([
      "|https://cdn.test/ads/*|",
      "||example.com/path/",
      "example.com",
    ]);
  });
  it("rejects a wildcard after the domain anchor", () => {
    const parsed = parseFilters("||*ads.test^");
    expect(parsed.network).toHaveLength(0);
    expect(parsed.problems[0].error).toContain("wildcard");
  });
  it("reports unsupported or malformed lines without dropping good ones", () => {
    const parsed = parseFilters(
      [
        "||ads.test^$badoption",
        "||ads.test^$domain=",
        "||a.test|b^",
        "bad host##.ad",
        "example.com##",
        "example.com##.ad{color:red}",
        "example.com##div:has-text(",
        "example.com##+js(alert, 1)",
        "example.com#$#hide-if-contains x",
        "||good.test^",
      ].join("\n"),
    );
    expect(parsed.problems.map((x) => x.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(parsed.network).toHaveLength(1);
    expect(parsed.cosmetic).toHaveLength(0);
    expect(parsed.problems[7].error).toContain("built-in lists only");
  });
  it("reads the wider syntax that other blockers use", () => {
    const parsed = parseFilters([
      "/ad[0-9]+/", "||pop.test^$popup", "||ads.test^$~script", "||ads.test^$important", "*$removeparam=ref,domain=shop.test",
      "news.test##div:has-text(Sponsored)", "news.test#?#.label:upward(2)", "news.test##.wide:style(max-width: 60em)", "brand.*##.promo",
      "||off.test^", "||off.test^$badfilter",
    ].join("\n"));
    expect(parsed.problems).toEqual([]);
    expect(parsed.network).toHaveLength(5);
    expect(parsed.network[0].condition.regexFilter).toBe("ad[0-9]+");
    expect(parsed.network[1]).toMatchObject({ request: false, popup: { host: "pop.test" } });
    expect(parsed.network[2].condition.resourceTypes).not.toContain("script");
    expect(parsed.network[4].action.redirect!.transform!.queryTransform!.removeParams).toEqual(["ref"]);
    expect(parsed.cosmetic.map((x) => x.selector[0])).toEqual(["?", "?", "$", "."]);
    expect(cosmeticFor("www.brand.co.uk", parsed.cosmetic)).toEqual([".promo"]);
    // The new-tab filter makes no request rule, and "important" beats an exception.
    const rules = toDynamicRules("||pop.test^$popup\n||a.test^$important\n@@||a.test^");
    expect(rules.map((r) => r.priority)).toEqual([tier.myImportant, tier.myAllow]);
  });
  it("ignores comments and empty text", () => {
    expect(parseFilters("")).toEqual({
      network: [],
      cosmetic: [],
      cosmeticExceptions: [],
      problems: [],
    });
    expect(parseFilters("! hello\n\n   \n").network).toEqual([]);
    expect(parseFilters("! hello").problems).toEqual([]);
  });
  it("caps the applied network rule count", () => {
    const text = Array.from(
      { length: MAX_NETWORK_FILTERS + 5 },
      (_, index) => "||ad" + index + ".test^",
    ).join("\n");
    const parsed = parseFilters(text);
    expect(parsed.network).toHaveLength(MAX_NETWORK_FILTERS);
    expect(parsed.problems).toHaveLength(5);
    expect(toDynamicRules(text)).toHaveLength(MAX_NETWORK_FILTERS);
  });
});
