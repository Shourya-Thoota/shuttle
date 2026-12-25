// The store that this build is for. scripts/build.mjs sets it.
declare const __TARGET__: "chrome" | "edge" | "opera" | "firefox";
const target = typeof __TARGET__ === "string" ? __TARGET__ : "chrome";
export const firefox = target === "firefox";
export const browserName = { chrome: "Chrome", edge: "Edge", opera: "Opera", firefox: "Firefox" }[target];
/** The page where the browser keeps keyboard shortcuts. Firefox lets no extension open its own. */
export const shortcutsPage = firefox ? "" : target + "://extensions/shortcuts";
/** How the browser reports a request that a filter rule stopped. */
export const refused = (error: string) => (firefox ? /^NS_ERROR_(?:ABORT|BLOCKED|NET_ON|CONTENT)|^Error code \d+$/.test(error) : error === "net::ERR_BLOCKED_BY_CLIENT");
export const ownPage = /^(?:chrome|moz)-extension:/;
/** A blocked request got one of the harmless local answers. */
export const isStandIn = (url: string) => /^(?:chrome|moz)-extension:\/\/[^/]+\/(?:stand-ins|web_accessible_resources)\//.test(url);
/** Read a sorted table of numbers. Opera's store refuses .bin files, so that build has JSON. */
export const readTable = async (name: string) => {
  const file = await fetch(chrome.runtime.getURL("rules/" + name + (target === "opera" ? ".json" : ".bin")));
  return new Uint32Array(target === "opera" ? await file.json() : await file.arrayBuffer());
};
