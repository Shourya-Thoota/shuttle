import { beforeEach, describe, expect, it, vi } from "vitest";

const setting = {
  mode: "fixed_servers",
  rules: { singleProxy: { scheme: "https", host: "us1.shuttle.vibhavgpt.com", port: 443 }, bypassList: ["shuttle.vibhavgpt.com", "bank.example"] },
};
const account = { node: "us1", session: "user", secret: "pass" };
let saved: Record<string, string>, listeners: Set<any>;
beforeEach(() => {
  vi.resetModules();
  saved = {};
  listeners = new Set();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => void (saved[k] = v), removeItem: (k: string) => void delete saved[k],
  });
  vi.stubGlobal("chrome", {
    storage: { session: { get: async () => ({ vpnCredential: account }) }, onChanged: { addListener: vi.fn() } },
    proxy: { onRequest: { hasListener: (f: any) => listeners.has(f), addListener: (f: any) => listeners.add(f), removeListener: (f: any) => listeners.delete(f) } },
    privacy: { network: { networkPredictionEnabled: { set: vi.fn(async () => {}), clear: vi.fn(async () => {}) } } },
    webRequest: { onErrorOccurred: { addListener: vi.fn() } },
  });
});
const load = async () => {
  const { route, firefoxProxy } = await import("../src/firefoxProxy");
  return { route, ...firefoxProxy() };
};

describe("the Firefox proxy", () => {
  it("sends requests to the gateway with the login and never offers a way around it", async () => {
    const { route } = await load();
    const answer = route("https://news.example/a", setting, account)!;
    expect(answer).toEqual([
      expect.objectContaining({ type: "https", host: "us1.shuttle.vibhavgpt.com", port: 443, proxyAuthorizationHeader: "Basic " + btoa("user:pass") }),
      null,
    ]);
  });
  it("gives the login to its own gateway only", async () => {
    const { route } = await load();
    const held = { mode: "fixed_servers", rules: { singleProxy: { scheme: "https", host: "shuttle-hold.invalid", port: 443 } } };
    for (const [s, a] of [[held, account], [setting, { ...account, node: "us2" }], [setting, undefined]] as const) {
      const [first, second] = route("https://news.example/", s, a)!;
      expect(first).not.toHaveProperty("proxyAuthorizationHeader");
      expect(second).toBeNull();
    }
  });
  it("leaves exact exceptions and this computer alone", async () => {
    const { route } = await load();
    for (const url of ["https://shuttle.vibhavgpt.com/api", "https://bank.example./", "http://localhost:3000/", "http://127.0.0.1/", "http://[::1]/"])
      expect(route(url, setting, account), url).toBeUndefined();
    for (const url of ["https://www.bank.example/", "https://localhost.example/", "https://127.0.0.1.example/", "wss://news.example/"])
      expect(route(url, setting, account), url).toHaveLength(2);
    expect(route("https://news.example/", undefined, account)).toBeUndefined();
  });
  it("listens at every start, then only while the VPN is on", async () => {
    vi.useFakeTimers();
    const first = await load();
    // Firefox keeps only a listener from the start for the time that the page sleeps.
    expect(listeners.size).toBe(1);
    await vi.advanceTimersByTimeAsync(1500);
    vi.useRealTimers();
    expect(listeners.size).toBe(0);
    expect((await first.settings.get({})).levelOfControl).toBe("controllable_by_this_extension");
    await first.settings.set({ value: setting });
    expect(listeners.size).toBe(1);
    listeners.clear();
    vi.resetModules();
    const { firefoxProxy } = await import("../src/firefoxProxy");
    const again = firefoxProxy();
    // No wait may come before this.
    expect(listeners.size).toBe(1);
    expect((await again.settings.get({})).value).toEqual(setting);
    await again.settings.clear({});
    expect(listeners.size).toBe(0);
    expect((await again.settings.get({})).value.mode).toBe("system");
  });
});
