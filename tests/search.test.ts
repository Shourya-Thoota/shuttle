import { describe, expect, it } from "vitest";
import { almost, everything, find } from "../src/search";

const s = { websiteRules: { "news.example.com": {} as never }, trusted: ["shop.example.org"] };
const pages = ["Overview", "Protection", "Site Rules", "Filter Lists", "My Filters", "Harmful Sites", "Activity", "VPN & Devices", "Account & Sync", "Appearance", "About"];
const first = (text: string) => find(text, s, pages)[0]?.name;

describe("dashboard search", () => {
  it("puts the obvious answer first", () => {
    for (const [text, name] of [
      ["dark mode", "Color theme"], ["theme", "Color theme"], ["kill switch", "Browser Kill Switch"], ["vpn", "VPN & Devices"], ["cookie", "Cookie notices"],
      ["youtube", "Ad Block"], ["ad", "Ad Block"], ["sign out", "Account & Sync"], ["geo", "Geo Spoof"], ["sync", "Account & Sync"], ["activity", "Activity"], ["filters", "My Filters"], ["scam", "Harmful Sites"],
      ["backup", "Settings backup"], ["whitelist", "Site Rules"], ["schedule", "Use a weekly schedule"], ["shop.example", "shop.example.org"],
    ]) expect([text, first(text)]).toEqual([text, name]);
  });
  it("forgives one typo and accents, and needs every word to match", () => {
    expect(first("cokie notices")).toBe("Cookie notices");
    expect(first("trakcer")).toBe("Tracker Block");
    expect(first("théme")).toBe("Color theme");
    expect(find("kill zebra", s, pages)).toEqual([]);
    expect(find("   ", s, pages)).toEqual([]);
    expect([almost("abcd", "abdc"), almost("abcd", "abd"), almost("abcd", "abxxd"), almost("abcd", "badc")]).toEqual([true, true, false, false]);
  });
  it("offers only pages that this build has, and no name twice on a page", () => {
    expect(find("vpn", s, pages.filter((p) => p !== "VPN & Devices" && p !== "Account & Sync")).every((x) => x.page !== "VPN & Devices")).toBe(true);
    expect(new Set(everything.map((x) => x.page + x.name)).size).toBe(everything.length);
    expect(everything.every((x) => pages.includes(x.page))).toBe(true);
  });
});
