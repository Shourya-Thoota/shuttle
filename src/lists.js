// Every list that Shuttle ships. The build, the worker and the dashboard share this file.
/** The core lists. One switch turns on every list of a category. */
export const coreLists = [
  { id: "easylist", category: "ads", name: "EasyList" },
  { id: "ublock", category: "ads", name: "uBlock filters" },
  { id: "easyprivacy", category: "trackers", name: "EasyPrivacy" },
  { id: "ublock-privacy", category: "trackers", name: "uBlock Privacy" },
  { id: "badware", category: "malvertising", name: "uBlock Badware risks" },
];
/**
 * Lists by the uBlock Origin authors. "set" is the rule set that holds them. These may
 * use every page script that ships with Shuttle, so they all come from one repository.
 */
export const ublockOrigin = "https://raw.githubusercontent.com/uBlockOrigin/uAssets/";
export const ublockLists = [
  { id: "ublock", set: "ads", parts: ["filters.min", "quick-fixes.min", "unbreak.min", "ubol-filters"] },
  { id: "ublock-privacy", set: "trackers", parts: ["privacy.min"] },
  { id: "badware", set: "malvertising", parts: ["badware.min"] },
  { id: "ublock-cookies", set: "cookies", parts: ["annoyances-cookies"] },
  { id: "ublock-overlays", set: "overlays", parts: ["annoyances-others"] },
].map((x) => ({ ...x, parts: x.parts.map((name) => "filters/" + name + ".txt") }));
/** The pinned lists behind one entry of the dashboard: a category or an optional list. */
export const listsOf = (entry) => {
  const core = coreLists.filter((x) => x.category === entry).map((x) => x.id);
  return core.length ? core : [entry, ...ublockLists.filter((x) => x.set === entry).map((x) => x.id)];
};
const region = (code, name, title, lang, url) => ({ id: "region-" + code, group: "region", name, about: title, lang, url });
const partners = "https://easylist-downloads.adblockplus.org/";
const raw = "https://raw.githubusercontent.com/";

export const extras = [
  {
    id: "cookies", group: "annoyance", name: "Cookie notices",
    about: "Hides consent banners, or answers them with the least tracking the site offers",
    parts: ["general_block", "general_hide", "thirdparty", "specific_block", "specific_hide", "specific_uBO",
      "international_specific_hide", "international_specific_block", "allowlist_general_hide", "allowlist"].map((x) => "easylist_cookie/easylist_cookie_" + x + ".txt"),
  },
  {
    id: "overlays", group: "annoyance", name: "Pop-in boxes",
    about: "Newsletter forms, notification requests and other boxes that cover the page",
    parts: ["annoyance_general_block", "annoyance_general_hide", "annoyance_thirdparty", "annoyance_specific_block", "annoyance_specific_hide",
      "annoyance_specific_uBO", "annoyance_international", "annoyance_allowlist", "annoyance_allowlist_general_hide",
      "newsletter_general_block", "newsletter_general_hide", "newsletter_thirdparty", "newsletter_specific_block", "newsletter_specific_hide",
      "newsletter_specific_uBO", "newsletter_shopping_specific_hide", "newsletter_shopping_specific_uBO", "newsletter_international_block",
      "newsletter_international_hide", "newsletter_allowlist", "newsletter_allowlist_general_hide",
      "notifications_general_block", "notifications_general_hide", "notifications_thirdparty", "notifications_specific_block",
      "notifications_specific_hide", "notifications_specific_uBO", "notifications_allowlist", "notifications_allowlist_general_hide",
    ].map((x) => "fanboy-addon/fanboy_" + x + ".txt"),
  },
  {
    id: "social", group: "annoyance", name: "Social buttons",
    about: "Share bars, like buttons and embedded follow boxes",
    parts: ["general_block", "general_hide", "thirdparty", "specific_block", "specific_hide", "specific_uBO", "international",
      "allowlist_general_hide", "allowlist"].map((x) => "fanboy-addon/fanboy_social_" + x + ".txt"),
  },
  {
    id: "chat", group: "annoyance", name: "Chat bubbles",
    about: "Support chat and chatbot buttons. Turn it off when you need a shop's live chat",
    parts: ["fanboy-addon/fanboy_chatapps_third-party.txt"],
  },
  {
    id: "ai", group: "annoyance", name: "AI add-ons",
    about: "AI answers, summaries and assistant buttons that sites add to their pages",
    parts: ["fanboy-addon/fanboy_ai_suggestions.txt"],
  },
  region("ar", "Arabic", "Liste AR", ["ar"], raw + "easylist/listear/master/Liste_AR.txt"),
  region("cs", "Czech and Slovak", "EasyList Czech and Slovak", ["cs", "sk"], raw + "tomasko126/easylistczechandslovak/master/filters.txt"),
  region("de", "German", "EasyList Germany", ["de", "lb", "rm"], "https://easylist.to/easylistgermany/easylistgermany.txt"),
  region("es", "Spanish", "EasyList Spanish", ["es", "ca", "gl", "eu"], partners + "easylistspanish.txt"),
  region("fi", "Finnish", "Adblock List for Finland", ["fi"], raw + "finnish-easylist-addition/finnish-easylist-addition/gh-pages/Finland_adb.txt"),
  region("fr", "French", "Liste FR", ["fr", "br", "oc"], partners + "liste_fr.txt"),
  region("he", "Hebrew", "EasyList Hebrew", ["he", "iw"], raw + "easylist/EasyListHebrew/master/EasyListHebrew.txt"),
  region("id", "Indonesian and Malay", "ABPindo", ["id", "ms"], raw + "ABPindo/indonesianadblockrules/master/subscriptions/abpindo.txt"),
  region("in", "Indian languages", "IndianList", ["hi", "bn", "gu", "kn", "ml", "mr", "ne", "or", "pa", "si", "ta", "te", "ur"], partners + "indianlist.txt"),
  region("it", "Italian", "EasyList Italy", ["it"], partners + "easylistitaly.txt"),
  region("ko", "Korean", "KoreanList", ["ko"], partners + "koreanlist.txt"),
  region("nl", "Dutch", "EasyList Dutch", ["nl", "af", "fy"], partners + "easylistdutch.txt"),
  region("pl", "Polish", "EasyList Polish", ["pl"], partners + "easylistpolish.txt"),
  region("pt", "Portuguese", "EasyList Portuguese", ["pt"], partners + "easylistportuguese.txt"),
  region("th", "Thai", "EasyList Thailand", ["th"], raw + "easylist-thailand/easylist-thailand/master/subscription/easylist-thailand.txt"),
  region("zh", "Chinese", "EasyList China", ["zh"], partners + "easylistchina.txt"),
];
/** Where list updates come from. Every part of one update has the same revision. */
export const listOrigin = "https://raw.githubusercontent.com/easylist/easylist/";
export const extraIds = extras.map((x) => x.id);
/** The High level adds these two. */
export const highLists = ["cookies", "overlays"];
/** Regional lists for the languages that the browser asks websites for. */
export const regionsFor = (languages) => {
  const codes = new Set(languages.map((x) => String(x).toLowerCase().split("-")[0]));
  return extras.filter((x) => x.lang?.some((code) => codes.has(code))).map((x) => x.id);
};
