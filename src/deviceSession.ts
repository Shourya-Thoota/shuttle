import { desktopProfile, setDesktop } from "./desktopIdentity";
import { valid, type Profile } from "./device";

// Device Control changes only the browser identity this tab reports. It uses a
// per-tab session rule and a page script, so it needs no debugger permission
// and shows no Chrome debugging notice. Mobile viewports require a debugger
// and are intentionally not part of this build.
export async function deviceCommand(
  tabId: number,
  action: string,
  profile?: Profile,
) {
  if (!Number.isInteger(tabId)) throw Error("Open a website first.");
  if (action === "status") return desktopProfile(tabId);
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active || !/^https?:\/\//.test(tab.url || ""))
    throw Error("Reopen Shuttle on the website you want to change.");
  const previous = await desktopProfile(tabId);
  if (action === "reset") {
    if (previous) {
      await setDesktop(tabId, null);
      await chrome.tabs.reload(tabId);
    }
    return null;
  }
  if (action !== "apply" || !profile || !valid(profile))
    throw Error("Choose a supported device profile.");
  const normal: Profile = { ...profile, customSize: false };
  if (previous && profileKey(previous) === profileKey(normal)) return previous;
  await setDesktop(tabId, normal);
  await chrome.tabs.reload(tabId);
  return normal;
}

function profileKey(profile: Profile) {
  return [profile.kind, profile.os, profile.browser || "Chrome"].join("|");
}

export function watchDevices(
  serial: <T>(work: () => Promise<T>) => Promise<T>,
) {
  chrome.tabs.onRemoved.addListener((id) =>
    serial(async () => {
      if (await desktopProfile(id)) await setDesktop(id, null);
    }).catch(() => {}),
  );
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (!change.url || /^https?:/.test(change.url)) return;
    return serial(async () => {
      if (await desktopProfile(id)) await setDesktop(id, null);
    }).catch(() => {});
  });
}
