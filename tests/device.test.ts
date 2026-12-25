import { afterEach, describe, expect, it, vi } from "vitest";
import {
  identity,
  nativeProfile,
  systems,
  valid,
  type Profile,
} from "../src/device";
import { deviceCommand, watchDevices } from "../src/deviceSession";

const phone: Profile = {
  kind: "Mobile",
  os: "Android",
  width: 390,
  height: 844,
};
describe("Device profiles", () => {
  for (const kind of ["Computer", "Mobile"] as const) {
    for (const os of systems[kind]) {
      it(
        "keeps " + os + " UA, platform and client hints consistent",
        () => {
          const p = { ...phone, kind, os };
          const id = identity(p, "Chrome/152.0.0.0");
          expect(id.userAgentMetadata).toMatchObject({
            platform: os,
            mobile: kind === "Mobile",
          });
          expect(id.userAgent).toContain(
            os === "iOS" ? "CriOS/152" : "Chrome/152",
          );
          expect(nativeProfile(id.userAgent, 390, 844)).toEqual(p);
          expect(valid(p)).toBe(true);
        },
      );
    }
  }
  it("rejects mismatched OS, non-integer and oversized values", () => {
    expect(valid({ ...phone, os: "Linux" })).toBe(false);
    for (const width of [239, 0, 400.2, 4097, Infinity, NaN])
      expect(valid({ ...phone, width })).toBe(false);
  });
  it("uses browser-specific tokens and excludes unsupported Safari combinations", () => {
    expect(valid({ ...phone, browser: "Safari" })).toBe(false);
    expect(
      identity({ ...phone, browser: "Edge" }, "Chrome/158.0").userAgent,
    ).toContain("EdgA/158");
    expect(
      identity({ ...phone, os: "iOS", browser: "Firefox" }, "").userAgent,
    ).toContain("FxiOS/");
    expect(
      identity(computer, "Chrome/152.0.0.0").userAgent,
    ).not.toContain("Chrome/152");
  });
});

const computer: Profile = {
  kind: "Computer",
  os: "macOS",
  browser: "Safari",
  width: 1440,
  height: 900,
};

function event() {
  const listeners: Array<(...args: any[]) => void> = [];
  return {
    listeners,
    addListener: (listener: (...args: any[]) => void) => {
      listeners.push(listener);
    },
  };
}

function mockChrome() {
  const store: Record<string, unknown> = {};
  const tabs = {
    get: vi.fn().mockResolvedValue({
      active: true,
      url: "https://reader.test/",
      width: 1100,
      height: 820,
    }),
    reload: vi.fn(),
    onRemoved: event(),
    onUpdated: event(),
  };
  const api = {
    storage: {
      session: {
        get: async (key: string) => ({ [key]: store[key] }),
        set: async (values: object) => {
          Object.assign(store, values);
        },
        remove: async (key: string) => {
          delete store[key];
        },
      },
    },
    declarativeNetRequest: {
      ResourceType: {
        MAIN_FRAME: "main_frame",
        SUB_FRAME: "sub_frame",
        STYLESHEET: "stylesheet",
        SCRIPT: "script",
        IMAGE: "image",
        FONT: "font",
        OBJECT: "object",
        XMLHTTPREQUEST: "xmlhttprequest",
        PING: "ping",
        CSP_REPORT: "csp_report",
        MEDIA: "media",
        WEBSOCKET: "websocket",
        OTHER: "other",
      },
      RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
      HeaderOperation: { SET: "set", REMOVE: "remove" },
      updateSessionRules: vi.fn().mockResolvedValue(undefined),
    },
    tabs,
    runtime: { sendMessage: vi.fn().mockResolvedValue(null) },
  };
  vi.stubGlobal("chrome", api);
  watchDevices((work) => work());
  return api;
}

afterEach(() => vi.unstubAllGlobals());

describe("Device Control without a debugger", () => {
  it("scopes a browser identity rule to one tab and restores defaults", async () => {
    const api = mockChrome();
    await deviceCommand(34, "apply", computer);
    const rule =
      api.declarativeNetRequest.updateSessionRules.mock.calls[0][0].addRules[0];
    expect(rule.condition.tabIds).toEqual([34]);
    expect(rule.action.requestHeaders).toContainEqual({
      header: "user-agent",
      operation: "set",
      value: expect.stringContaining("Version/18.5 Safari/"),
    });
    expect(rule.action.requestHeaders).toContainEqual({
      header: "sec-ch-ua",
      operation: "remove",
    });
    expect(await deviceCommand(34, "status")).toMatchObject(computer);
    expect(api.tabs.reload).toHaveBeenCalledWith(34);
    await deviceCommand(34, "reset");
    expect(await deviceCommand(34, "status")).toBeNull();
    expect(api.tabs.reload).toHaveBeenCalledTimes(2);
  });
  it("does not write a duplicate rule for the same identity", async () => {
    const api = mockChrome();
    await deviceCommand(12, "apply", computer);
    await deviceCommand(12, "apply", { ...computer, browser: "Chrome" });
    const calls =
      api.declarativeNetRequest.updateSessionRules.mock.calls.length;
    await deviceCommand(12, "apply", { ...computer, browser: "Chrome" });
    expect(api.declarativeNetRequest.updateSessionRules).toHaveBeenCalledTimes(
      calls,
    );
  });
  it("supports mobile reported browser identities without changing the viewport", async () => {
    const api = mockChrome();
    await deviceCommand(4, "apply", { ...phone, browser: "Chrome" });
    const rule =
      api.declarativeNetRequest.updateSessionRules.mock.calls[0][0].addRules[0];
    expect(rule.condition.tabIds).toEqual([4]);
    expect(rule.action.requestHeaders).toContainEqual({
      header: "sec-ch-ua-mobile",
      operation: "set",
      value: "?1",
    });
    expect(rule.action.requestHeaders).toContainEqual({
      header: "user-agent",
      operation: "set",
      value: expect.stringContaining("Android"),
    });
    expect(await deviceCommand(4, "status")).toMatchObject({
      kind: "Mobile",
      os: "Android",
      browser: "Chrome",
      customSize: false,
    });
  });
  it("rejects restricted tabs and incompatible OS/browser combinations", async () => {
    const api = mockChrome();
    await expect(
      deviceCommand(4, "apply", { ...phone, os: "Android", browser: "Safari" }),
    ).rejects.toThrow("Choose a supported device profile.");
    api.tabs.get.mockResolvedValueOnce({
      active: true,
      url: "chrome://settings",
    });
    await expect(deviceCommand(4, "apply", computer)).rejects.toThrow();
    expect(
      api.declarativeNetRequest.updateSessionRules,
    ).not.toHaveBeenCalled();
  });
  it("clears the identity when the tab closes", async () => {
    const api = mockChrome();
    await deviceCommand(7, "apply", computer);
    await api.tabs.onRemoved.listeners[0](7);
    expect(await deviceCommand(7, "status")).toBeNull();
  });
});
