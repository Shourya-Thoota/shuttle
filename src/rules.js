import redirects from "../ublock/js/redirect-resources.js";
export const resources = [
  "script",
  "image",
  "stylesheet",
  "xmlhttprequest",
  "sub_frame",
  "media",
  "font",
  "ping",
  "websocket",
  "other",
  "object",
];
// Chrome applies the highest priority match, and an allow rule cancels every block
// below it. The compiler of uBlock Origin gives 10 to a block, 11–29 to a redirect, 30
// to an exception, 40 to an "important" block and 41–49 to an "important" redirect.
// Shuttle keeps those steps, but puts ads under trackers. So one short allow rule can
// switch ads off on a site while its trackers stay blocked.
export const tier = {
  links: 1,
  /** Rules that change a request and do not stop it, such as $removeparam and $csp. */
  change: 3,
  ads: 10,
  adsStandIn: 11,
  siteAdsOff: 30,
  trackers: 40,
  trackerStandIn: 41,
  exception: 60,
  important: 70,
  siteTrackersOff: 80,
  identity: 85,
  essential: 90,
  malvertising: 95,
  siteSwitch: 100,
  customBlock: 120,
  myBlock: 125,
  myRedirect: 126,
  customAllow: 130,
  myAllow: 160,
  myImportant: 165,
  trusted: 1000,
};
/** The steps for the filters of one set. "base" is the step of a plain block. */
export const steps = (base) =>
  base === tier.malvertising
    ? { block: base, redirect: base + 1, allow: base + 2, important: base + 3 }
    : { block: base, redirect: base + 1, allow: tier.exception, important: tier.important };
/** Move a rule from the steps of uBlock Origin to those above. */
export function placed({ action, priority, condition }, base) {
  const to = steps(base), changes = action.type === "modifyHeaders" || !!action.redirect?.transform || priority === 1;
  const step = changes
    ? priority > 30 ? tier.exception + 1 : tier.change
    : base === tier.malvertising
      ? priority >= 40 ? to.important : priority === 30 ? to.allow : priority > 10 ? to.redirect : to.block
      : priority >= 40 ? priority + 30 : priority === 30 ? to.allow : priority - 10 + base;
  return { action, priority: step, condition };
}
/** Open Shuttle's warning in place of a page that a scam list names. */
export const warning = (condition) => ({
  priority: tier.malvertising,
  action: { type: "redirect", redirect: { extensionPath: "/blocked.html?listed" } },
  condition: { ...condition, resourceTypes: ["main_frame"] },
});
// Many pages stop when these scripts are missing, because they wait for a callback.
// Shuttle answers with a small local file instead. It contacts nobody. The lists do the
// same for most of them with files of uBlock Origin. These are the ones they leave out.
const standIns = [
  ["ads", "ima.js", ["||imasdk.googleapis.com/js/sdkloader/ima3.js", "||imasdk.googleapis.com/js/sdkloader/ima3_debug.js"]],
  ["trackers", "beacon.js", ["||scorecardresearch.com/cs/*/beacon.js"]],
  ["trackers", "chartbeat.js", ["||static.chartbeat.com/js/chartbeat.js", "||static.chartbeat.com/js/chartbeat_mab.js", "||static.chartbeat.com/js/chartbeat_video.js"]],
  ["trackers", "fingerprint.js", ["||fpjscdn.net/v3/", "||fpnpmcdn.net/v3/"]],
];
// uBlock Origin has a harmless file for each of these names. Shuttle ships the same files.
const files = new Map([...redirects].flatMap(([file, { alias = [] }]) =>
  file === "click2load.html" ? [] : [file, ...[alias].flat()].map((name) => [name, "/web_accessible_resources/" + file])));
// Lists that are not made for uBlock Origin use other names for the same thing.
const others = { "1x1-transparent-gif": "1x1.gif", "2x2-transparent-png": "2x2.png", "3x2-transparent-png": "3x2.png", "32x32-transparent-png": "32x32.png", noopcss: "noop.css", "google-ima3": "google-ima.js", "blank-text": "noop.txt", "blank-html": "noop.html", "blank-css": "noop.css", "blank-js": "noop.js", "blank-mp3": "noop-0.1s.mp3", "blank-mp4": "noop-1s.mp4", none: "empty", noopxml: "noop-vmap1.xml" };
/** Find the local file for "redirect=name:10" or "rewrite=abp-resource:name". */
export function standInFor(value) {
  const name = value.replace(/^abp-resource:/, "").replace(/:-?\d+$/, "");
  return files.get(name) || files.get(Object.hasOwn(others, name) ? others[name] : "") || "";
}
export const standInRules = (category) =>
  standIns
    .filter(([c]) => c === category)
    .flatMap(([, file, urls]) =>
      urls.map((urlFilter) => ({
        action: { type: "redirect", redirect: { extensionPath: "/stand-ins/" + file } },
        priority: category === "ads" ? tier.adsStandIn : tier.trackerStandIn,
        condition: { urlFilter, domainType: "thirdParty", resourceTypes: ["script"] },
      })),
    );
export const network = [
  "ads",
  "trackers",
  "malvertising",
  "compatibility",
  "strict",
];
// "privacy" has no rule set of its own now. Older versions still sync the name.
export const categories = [...network, "privacy", "cosmetic", "annoyances"];
export function rule(entry, id) {
  const allow = entry.category === "compatibility";
  return {
    id,
    priority: allow
      ? tier.essential
      : entry.category === "ads" || entry.category === "malvertising"
        ? tier[entry.category]
        : tier.trackers,
    action: { type: allow ? "allow" : "block" },
    condition: {
      ...(entry.domains
        ? { requestDomains: entry.domains }
        : {
            urlFilter:
              entry.urlFilter || "||" + entry.host + (entry.path || "^"),
          }),
      ...(entry.excludedInitiatorDomains
        ? { excludedInitiatorDomains: entry.excludedInitiatorDomains }
        : {}),
      ...(entry.scope === "any" ? {} : { domainType: "thirdParty" }),
      resourceTypes:
        entry.types || resources,
    },
  };
}
