// Everything that the search bar of the dashboard can find, and the order of the results.
import { extras } from "./lists";
import type { Settings } from "./state";

export type Found = {
  /** The words on the page. The search bar scrolls to them. */
  name: string;
  page: string;
  about?: string;
  /** Other words that people use for it. */
  words?: string;
  /** Opens the rules of this website. */
  host?: string;
};

const at = (page: string, items: [name: string, about: string, words?: string][]): Found[] => items.map(([name, about, words]) => ({ name, page, about, words }));

const settings: Found[] = [
  ...at("Protection", [["Protection", "Ads, trackers and scams", "block"]]),
  ...at("Filter Lists", [["Filter Lists", "What Shuttle blocks", "filters"]]),
  ...at("My Filters", [["My Filters", "Write your own filters and block hosts", "custom rules cosmetic hide element css"]]),
  ...at("Harmful Sites", [["Harmful Sites", "Warnings for scam pages", "phishing dangerous"]]),
  ...at("Activity", [["Activity", "Charts, live requests and logs", "history statistics"]]),
  ...at("Appearance", [["Appearance", "Layout, colors and glass", "look style design"]]),
  ...at("Overview", [["Quick controls", "Ad Block, cookie notices and harmful sites in one place", "home dashboard status"]]),
  ...at("Protection", [
    ["Global protection", "Turns all of Shuttle on or off", "power pause stop disable enable everything"],
    ["Ad Block", "Blocks ads, pop-ups and empty boxes", "adblock adblocker advert ads popups video youtube"],
    ["Level", "Low, Medium or High ad blocking", "strength strict aggressive low medium high mode"],
    ["Intelligent Analysis", "Finds sponsored boxes that no list knows", "ai smart sponsored detect"],
    ["Helpers for big websites", "Extra help for YouTube, MSN, Reddit and others", "youtube msn reddit twitter x facebook instagram twitch presets"],
    ["Tracker Block", "Stops analytics and hidden pixels", "tracking privacy analytics spy"],
    ["Identity Protection", "Removes cookies and referrers from other sites", "privacy third-party cookies referrer fingerprint"],
    ["Do-not-sell signal", "Tells sites not to sell your data", "gpc global privacy control dnt do not track sell"],
    ["Link Cleaner", "Removes tracking codes from links", "url utm clean copy short link"],
    ["Harmful Site Blocker", "Warns you before scam pages", "phishing scam malware virus safe security warning"],
    ["Count on the icon", "Shows how many requests were blocked", "badge number toolbar counter"],
    ["Keyboard shortcuts", "Hide something or pause a site with the keyboard", "hotkeys keys alt shift"],
  ]),
  ...at("Site Rules", [["Site Rules", "Allow ads or turn protection off on one site", "whitelist allowlist exception trusted website per-site disable unblock broken"]]),
  ...at("Filter Lists", [
    ["Check for updates", "Get the newest filters now", "refresh update filters lists"],
    ["Core lists", "The main ad and tracker lists", "easylist easyprivacy filters"],
    ["Extra tracker hosts", "More analytics and consent services", "strict hosts"],
    ["Update every day", "Downloads new filters by itself", "automatic auto update daily"],
    ["Annoyances", "Cookie notices, chat bubbles, newsletters and more", "optional popups banners"],
    ["Languages and regions", "Lists for local ad networks", "country language regional foreign"],
    ["Your lists", "Add a filter list by address", "custom import subscribe url hosts file add"],
  ]),
  ...at("My Filters", [
    ["Blocked and allowed hosts", "Always block or always allow a host", "domain block allow custom host"],
  ]),
  ...at("Harmful Sites", [
    ["Blocked sites", "Sites that always show a warning", "block website parental"],
    ["Allowed sites", "Sites that never show a warning", "unblock false alarm"],
    ["Security events", "What the Harmful Site Blocker stopped", "history log scam"],
  ]),
  ...at("Activity", [
    ["Live requests", "See what pages ask for, and why something is missing", "network log logger debug watch"],
    ["Blocking activity", "Ads and trackers blocked each day", "chart stats statistics graph history count"],
    ["Automatic sync", "Every five minutes and after changes", "automatic account sync"],
    ["Sync daily counts", "Include saved counts and the device name", "account share activity"],
    ["Page cleanup", "What Shuttle hid or closed inside pages", "log csv json export"],
    ["Keep a local change log", "The last 40 setting changes", "history recent changes"],
  ]),
  ...at("VPN & Devices", [
    ["VPN & Devices", "Connect, choose a location and see your data", "vpn connect server country city location ip proxy allowance data speed"],
    ["Browser Kill Switch", "Holds requests if the VPN drops", "vpn killswitch leak"],
    ["Auto failover", "Tries another server after errors", "vpn reconnect switch server"],
    ["VPN bypass list", "Sites that skip the VPN", "split tunnel exclude exception direct"],
    ["Geo Spoof", "Match the browser location to the VPN", "gps location geolocation fake"],
    ["Connect when the browser starts", "Turns the VPN on by itself", "auto connect startup automatic vpn"],
    ["Use a weekly schedule", "Choose days and times for the VPN", "timer time days automatic vpn"],
    ["Show allowance alerts", "Tells you when your data runs low", "notification limit usage gb vpn"],
    ["Connection check", "Tests the VPN and shows your IP", "ip test latency ping vpn"],
    ["Blocked destination review", "Report a site that the VPN blocks", "report unblock vpn"],
  ]),
  ...at("Account & Sync", [["Account & Sync", "Sign in, sync now or sign out", "login log in logout account vibhav vibhavos vibhavgpt email plan profile cloud backup"], ["Sign in another device", "Approve a device with a code", "login code pair"]]),
  ...at("Appearance", [
    ["Layout", "Simple or Full", "simple full view mode advanced beginner"],
    ["Color theme", "Light, dark or the same as your system", "dark light night mode theme"],
    ["Accent color", "The color of switches and buttons", "colour blue tint"],
    ["Reduce motion", "Turns animations off", "animation accessibility"],
    ["Compact popup", "Fits more in the panel", "dense small size"],
    ["Reduce transparency", "Solid surfaces instead of glass", "blur glass opaque accessibility"],
    ["Hide IP addresses", "Useful when you share your screen", "privacy streaming"],
    ["Connection colors", "The VPN panel turns green when connected", "green vpn"],
    ["Connection sounds", "A tone when the VPN connects", "audio sound mute vpn"],
  ]),
  ...at("About", [
    ["About", "Version, privacy and credits", "version help support contact licence license source policy"],
    ["Settings backup", "Save or restore your settings", "export import restore file transfer"],
    ["Run setup again", "Choose the first settings again", "welcome start tutorial"],
    ["Reset settings", "Back to the defaults", "clear delete factory default"],
  ]),
  ...extras.map((x) => ({ name: x.name, page: "Filter Lists", about: x.about, words: x.group === "region" ? "language region country list" : "annoyance popup banner widget" })),
];

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}.]+/gu, " ").trim();
/** One wrong, missing, extra or swapped letter. */
export function almost(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

function points(word: string, name: string[], rest: string[]) {
  let best = 0;
  for (const [list, whole, start, near] of [[name, 10, 8, 4], [rest, 5, 4, 2]] as const)
    for (const w of list) {
      if (w === word) best = Math.max(best, whole);
      else if (w.startsWith(word)) best = Math.max(best, start);
      else if (word.length > 2 && w.includes(word)) best = Math.max(best, near);
      else if (word.length > 3 && (almost(word, w) || (w.length > word.length && almost(word, w.slice(0, word.length))))) best = Math.max(best, near - 1);
    }
  return best;
}

/** The best matches first. Every word has to match something. */
export function find(text: string, s: Pick<Settings, "websiteRules" | "trusted">, pages: string[], most = 7): Found[] {
  const words = plain(text).split(" ").filter(Boolean);
  if (!words.length) return [];
  const sites = pages.includes("Site Rules")
    ? [...new Set([...Object.keys(s.websiteRules), ...s.trusted])].map((host) => ({ name: host, page: "Site Rules", about: "Rules for this website", host }))
    : [];
  return [...settings.filter((x) => pages.includes(x.page)), ...sites]
    .map((x: Found, order) => {
      const name = plain(x.name).split(" "), rest = plain([x.page, x.about, x.words].join(" ")).split(" ");
      const each = words.map((w) => points(w, name, rest));
      const exact = (plain(x.name).startsWith(words.join(" ")) ? 6 : 0) + (x.name === x.page && words.some((w) => name.some((n) => n.startsWith(w))) ? 7 : 0);
      return { x, order, score: each.every(Boolean) ? each.reduce((a, b) => a + b, exact) : 0 };
    })
    .filter((r) => r.score)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, most)
    .map((r) => r.x);
}
export const everything = settings;
