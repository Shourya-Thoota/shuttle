import { identity, type Profile } from "./device";

// Only this tab's HTTP(S) traffic is affected. Session rules and storage both
// expire on browser exit, including when the MV3 worker sleeps in between.
const key = (id: number) => "desktopIdentity:" + id;
export async function desktopProfile(id: number): Promise<Profile | null> {
  return (
    ((await chrome.storage.session.get(key(id)))[key(id)] as
      Profile | undefined) ?? null
  );
}
function desktopRule(
  id: number,
  profile: Profile,
  ua: string,
): chrome.declarativeNetRequest.Rule {
  const { userAgent, userAgentMetadata: meta } = identity(profile, ua);
  const hints = meta.brands.length > 0;
  const headers: Record<string, string | undefined> = {
    "user-agent": userAgent,
    "sec-ch-ua": hints
      ? meta.brands
          .map((b) => '"' + b.brand + '";v="' + b.version + '"')
          .join(", ")
      : undefined,
    "sec-ch-ua-platform": hints ? '"' + meta.platform + '"' : undefined,
    "sec-ch-ua-mobile": hints ? (meta.mobile ? "?1" : "?0") : undefined,
  };
  for (const field of [
    "platform-version",
    "arch",
    "bitness",
    "model",
    "full-version",
    "full-version-list",
    "wow64",
    "form-factors",
  ])
    headers["sec-ch-ua-" + field] = undefined;
  return {
    id,
    priority: 100,
    condition: {
      tabIds: [id],
      regexFilter: "^https?://",
      resourceTypes: Object.values(chrome.declarativeNetRequest.ResourceType),
    },
    action: {
      type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
      requestHeaders: Object.entries(headers).map(([header, value]) =>
        value === undefined
          ? {
              header,
              operation: chrome.declarativeNetRequest.HeaderOperation.REMOVE,
            }
          : {
              header,
              value,
              operation: chrome.declarativeNetRequest.HeaderOperation.SET,
            },
      ),
    },
  };
}
export async function setDesktop(id: number, profile: Profile | null) {
  const update = (p: Profile | null) =>
    chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [id],
      addRules: p ? [desktopRule(id, p, navigator.userAgent)] : [],
    });
  await update(profile);
  if (!profile) return chrome.storage.session.remove(key(id));
  try {
    await chrome.storage.session.set({ [key(id)]: profile });
  } catch (error) {
    await update(null);
    throw error;
  }
}

// Chrome serializes this function into the page. It receives only the public
// browser profile, never extension objects or other tabs' information.
export function exposeIdentity(info: ReturnType<typeof identity>) {
  const { userAgent, platform, userAgentMetadata: meta } = info;
  const low = {
    brands: meta.brands,
    mobile: meta.mobile,
    platform: meta.platform,
  };
  const data = meta.brands.length
    ? {
        ...low,
        toJSON: () => ({ ...low }),
        async getHighEntropyValues(keys: string[]) {
          const values: Record<string, unknown> = {
            ...meta,
            uaFullVersion: meta.fullVersion,
          };
          return {
            ...low,
            ...Object.fromEntries(
              keys
                .filter((k) => Object.hasOwn(values, k))
                .map((k) => [k, values[k]]),
            ),
          };
        },
      }
    : undefined;
  const props = {
    userAgent,
    appVersion: userAgent.replace(/^Mozilla\//, ""),
    platform,
    userAgentData: data,
    vendor: userAgent.includes("Firefox/")
      ? ""
      : userAgent.includes("Version/")
        ? "Apple Computer, Inc."
        : "Google Inc.",
  };
  for (const [name, value] of Object.entries(props))
    Object.defineProperty(navigator, name, {
      get: () => value,
      configurable: true,
    });
}
export async function applyDesktopDocument(tabId: number, documentId: string) {
  const profile = await desktopProfile(tabId);
  if (!profile) return;
  await chrome.scripting.executeScript({
    target: { tabId, documentIds: [documentId] },
    world: "MAIN",
    injectImmediately: true,
    func: exposeIdentity,
    args: [identity(profile, navigator.userAgent)],
  });
}
