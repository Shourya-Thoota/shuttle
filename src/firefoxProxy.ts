// Firefox asks an extension about each request instead of keeping one proxy setting. This file
// answers those questions, and gives vpnBrowser.ts the parts of Chrome's proxy API that it uses.
type Value = { mode: string; rules?: { singleProxy?: { scheme: string; host: string; port: number }; bypassList?: string[] } };
type Login = { node?: string; session?: string; secret?: string } | undefined;
type Answer = Record<string, unknown> | null;

// The extension's page sleeps when it is idle, and the first request wakes it. The setting must be
// readable at once then.
const key = "shuttle-proxy";
function read(): Value | undefined {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") || undefined;
  } catch {
    return undefined;
  }
}
const local = (host: string) => host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(host);

/** Undefined leaves the request to the browser's own settings. */
export function route(url: string, setting: Value | undefined, account: Login): Answer[] | undefined {
  const proxy = setting?.rules?.singleProxy;
  if (!proxy) return undefined;
  const host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  if (local(host) || setting.rules?.bypassList?.includes(host)) return undefined;
  const known = account?.session && account.secret && account.node + ".shuttle.vibhavgpt.com" === proxy.host;
  return [
    {
      type: proxy.scheme, host: proxy.host, port: proxy.port,
      ...(known && {
        proxyAuthorizationHeader: "Basic " + btoa(account.session + ":" + account.secret),
        connectionIsolationKey: account.session,
      }),
    },
    // Without this, Firefox would go around a proxy that fails.
    null,
  ];
}

/** Call this once, at the start of the background page. */
export function firefoxProxy() {
  let value = read();

  let login: Login;
  const loadLogin = async () => {
    login = (await chrome.storage.session.get("vpnCredential")).vpnCredential as Login;
  };
  const loaded = loadLogin().catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && changes.vpnCredential) login = changes.vpnCredential.newValue as Login;
  });

  async function answer(details: { url: string }) {
    await loaded;
    return route(details.url, value, login);
  }
  const requests = () =>
    (chrome.proxy as unknown as { onRequest: chrome.events.Event<typeof answer> & { addListener(f: typeof answer, filter: object): void } }).onRequest;
  const listen = () => {
    if (!requests().hasListener(answer)) requests().addListener(answer, { urls: ["<all_urls>"] });
  };
  // Firefox arms a listener for the time that this page sleeps only if the page added it while it
  // started, so add it even with the VPN off. Dropping it now keeps it out of the way while awake.
  listen();
  if (!value) void loaded.then(() => setTimeout(() => value || requests().removeListener(answer), 1000));

  const prediction = () => chrome.privacy.network.networkPredictionEnabled;
  const settings = {
    get: async (_: object) => {
      const now = read();
      return { levelOfControl: now ? "controlled_by_this_extension" : "controllable_by_this_extension", value: now || ({ mode: "system" } as Value) };
    },
    async set({ value: next }: { value: Value; scope?: string }) {
      localStorage.setItem(key, JSON.stringify(next));
      value = next;
      await loadLogin();
      listen();
      // Firefox looks up names for predicted pages outside the proxy.
      await prediction().set({ value: false });
    },
    async clear(_: object) {
      localStorage.removeItem(key);
      value = undefined;
      requests().removeListener(answer);
      await prediction().clear({});
    },
    // Nothing else can change this setting.
    onChange: { addListener(_: () => void) {} },
  };
  const onProxyError = {
    addListener(run: (error: { fatal: boolean }) => void) {
      chrome.webRequest.onErrorOccurred.addListener(
        ({ error }) => {
          // A gateway that goes away can look like a broken connection to the site.
        if (value && /PROXY|NET_(?:RESET|INTERRUPT|TIMEOUT)|CONNECTION_REFUSED/.test(error)) run({ fatal: /PROXY_CONNECTION_REFUSED|UNKNOWN_PROXY/.test(error) });
        },
        { urls: ["<all_urls>"] },
      );
    },
  };
  return { settings, onProxyError };
}
