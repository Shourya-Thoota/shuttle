import { firefox } from "./target";

// Mozilla's rules: an add-on asks before account data leaves the browser. scripts/build.mjs lists the same kinds.
const permission = { data_collection: ["authenticationInfo", "browsingActivity", "personallyIdentifyingInfo"] } as chrome.permissions.Permissions;
/** Call this first in a click handler, because Firefox shows its question only right after a click. */
export async function allowAccount() {
  if (!firefox) return;
  // Firefox closes the panel when it asks, so the question belongs on the full page.
  if (location.pathname === "/popup.html") {
    if (await chrome.permissions.contains(permission)) return;
    await chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html#Account%20%26%20Sync") });
    window.close();
    throw Error("Continue on the page that opened.");
  }
  if (!(await chrome.permissions.request(permission))) throw Error("An account needs this permission. Everything else in Shuttle works without it.");
}
