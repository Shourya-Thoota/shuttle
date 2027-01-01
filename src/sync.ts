import plans from "../vpn/plans.json" with { type: "json" };
import { planFor } from "../vpn/tiers.mjs";
import type { Settings } from "./state";
import { getHistory, putHistory, acceptHistory } from "./history";
import { claimBlocks, confirmBlocks } from "./tally";

export type VibhavAccount = {
  account_id: string;
  info: {
    email: string;
    name: string;
    avatar_url: string;
  };
  paid: boolean;
  plan: string;
  subscription_status: string;
  first_payment_verified?: boolean;
  is_trial?: boolean;
  current_period_end?: string | null;
  plan_source?: string;
  raw_plan?: string;
  updated_at: string;
};

type AccessClass = "paid" | "trial" | "promo" | "free";

type VpnEntitlement = {
  allowed: boolean;
  reason: AccessClass;
  plan: string | null;
  monthlyGb: number | null;
  deviceLimit: number;
  unlimited: boolean;
};

/**
 * Classify the account from Vibhav billing data. The account is never
 * trusted to send its own class. Unknown sources and statuses fail closed.
 */
export function accessClassFor(
  account: VibhavAccount | null | undefined,
): AccessClass {
  if (!account?.paid) return "free";
  if (account.is_trial) return "trial";
  const status = (account.subscription_status || "").toLowerCase();
  if (status === "trialing") return "trial";
  const source = (account.plan_source || "none").toLowerCase();
  if (
    source === "complimentary" ||
    source === "internal" ||
    source === "promo"
  ) {
    return "promo";
  }
  if (source !== "stripe" && source !== "google_play" && source !== "paypal")
    return "free";
  // Paid VPN access requires explicit payment evidence.
  if (account.first_payment_verified !== true) return "free";
  if (status !== "active") return "free";
  const end = account.current_period_end
    ? Date.parse(account.current_period_end)
    : Number.NaN;
  if (!Number.isFinite(end) || end <= Date.now() || account.is_trial !== false)
    return "free";
  return "paid";
}

export function vpnEntitlementFor(
  account: VibhavAccount | null | undefined,
): VpnEntitlement {
  const plan = planFor(account) as keyof typeof plans;
  const limits = plans[plan];
  return {
    allowed: Boolean(account?.account_id),
    reason: accessClassFor(account),
    plan,
    monthlyGb: limits.highSpeedBytes / 1e9,
    deviceLimit: limits.devices,
    unlimited: false,
  };
}

export type SyncState = {
  serverUrl: string;
  sessionId: string;
  account: VibhavAccount | null;
  lastSync: string;
  status: "signed-out" | "signing-in" | "synced" | "syncing" | "error";
  error: string;
};

declare const __SYNC_URL__: string;

export const DEFAULT_SYNC_SERVER =
  typeof __SYNC_URL__ === "string" ? __SYNC_URL__ : "";
export const SYNC_ENABLED = Boolean(DEFAULT_SYNC_SERVER);

/** Shuttle's server before 2.7.6. It is the same server, so a saved sign-in carries over. */
const FORMER_SYNC_SERVER = "https://shuttle.vibhavgpt.com";
/** Shuttle's own addresses. They always load outside the VPN. */
export const SYNC_HOSTS = DEFAULT_SYNC_SERVER
  ? [...new Set([new URL(DEFAULT_SYNC_SERVER).hostname, new URL(FORMER_SYNC_SERVER).hostname])]
  : [];

export const emptySyncState: SyncState = {
  serverUrl: DEFAULT_SYNC_SERVER,
  sessionId: "",
  account: null,
  lastSync: "",
  status: "signed-out",
  error: "",
};

export function normalizeServerUrl(url?: string): string {
  const clean = (url || DEFAULT_SYNC_SERVER).trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(clean) || clean === FORMER_SYNC_SERVER) return DEFAULT_SYNC_SERVER;
  return clean;
}

export function extractSyncableSettings(s: Settings) {
  return {
    adLevel: s.adLevel,websiteRules:s.websiteRules,disabledPresets:s.disabledPresets,
    lists: s.lists, signals: s.signals, badge: s.badge,
    // Shuttle 2.2 and older refuse synced settings without this one.
    efficiency: false,
    analysis: s.analysis,
    analysisLevel: s.analysisLevel,
    linkCleaner: s.linkCleaner,
    harmful: s.harmful,
    accent: s.accent,
    identity: s.identity,
    on: s.pauseUntil ? true : s.on,
    categories: s.categories,
    trusted: s.trusted,
    blockedSites: s.blockedSites,
    unblockedSites: s.unblockedSites,
    custom: s.custom,
    myFilters: s.myFilters,
    theme: s.theme,
    reduced: s.reduced,
    logging: s.logging,
    automatic: s.automatic,
  };
}

export function toSyncState(saved: unknown): SyncState {
  const cur = (saved || {}) as Partial<SyncState>;
  return {
    ...emptySyncState,
    ...cur,
    serverUrl: normalizeServerUrl(cur.serverUrl),
  };
}

export async function readSyncState(): Promise<SyncState> {
  return toSyncState((await chrome.storage.local.get("vibhavSync")).vibhavSync);
}

export async function writeSyncState(next: SyncState): Promise<SyncState> {
  await chrome.storage.local.set({ vibhavSync: next });
  return next;
}

export async function startVibhavLogin(
  serverUrl?: string,
  verify = false,
): Promise<{
  state: string;
  authUrl: string;
  sync: SyncState;
}> {
  const cur = await readSyncState();
  const base = normalizeServerUrl(serverUrl || cur.serverUrl);
  if (!base) {
    throw new Error(
      "Sync server URL not configured. Set SHUTTLE_SYNC_URL in your build environment or .env.",
    );
  }
  if (
    verify &&
    (!cur.account ||
      !cur.sessionId ||
      base !== DEFAULT_SYNC_SERVER ||
      base !== cur.serverUrl)
  )
    throw Error("Sign in again from Account & Sync.");
  const res = await fetch(`${base}/api/auth/start`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(verify ? { "X-Shuttle-Session": cur.sessionId! } : {}),
    },
    credentials: "omit",
    redirect: "error",
    body: JSON.stringify({ extensionId: chrome.runtime.id, verify }),
    signal: AbortSignal.timeout(12000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.state || !data.authUrl) {
    throw new Error(data.error || "Could not reach Shuttle sync server.");
  }
  const sync = await writeSyncState({
    ...cur,
    serverUrl: base,
    status: "signing-in",
    error: "",
  });
  return { state: data.state, authUrl: data.authUrl, sync };
}

export async function pollVibhavLogin(
  serverUrl: string,
  state: string,
): Promise<{ done: boolean; sessionId?: string; account?: VibhavAccount }> {
  const base = normalizeServerUrl(serverUrl);
  if (!base) throw new Error("Missing sync server URL.");
  const res = await fetch(
    `${base}/api/auth/poll?state=${encodeURIComponent(state)}`,
    { cache: "no-store", signal: AbortSignal.timeout(12000) },
  );
  if (res.status === 404)
    throw new Error("Sign-in timed out. Please try again.");
  if (!res.ok) throw new Error("Sign-in check failed.");
  const data = await res.json();
  if (data.status === "complete" && data.sessionId && data.account) {
    return {
      done: true,
      sessionId: data.sessionId,
      account: data.account as VibhavAccount,
    };
  }
  return { done: false };
}

/** Send the last count before a sign-out, because this browser may not come back. */
async function sendBlocks(cur: SyncState) {
  const owner = cur.account?.account_id;
  if (!owner) return;
  const blocked = await claimBlocks(owner);
  if (cur.serverUrl !== DEFAULT_SYNC_SERVER || blocked.n === blocked.sent || (await getHistory(owner)).syncPaused) return;
  const res = await fetch(cur.serverUrl + "/api/sync", {
    headers: { "X-Shuttle-Session": cur.sessionId, "Content-Type": "application/json" },
    method: "PUT",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
    body: JSON.stringify({ protocol: 2, blocked: { id: blocked.id, n: blocked.n, sent: blocked.sent } }),
  });
  const payload = res.ok ? await res.json() : null;
  if (payload?.account?.account_id === owner) await confirmBlocks(owner, blocked, payload.blocked);
}

export async function logoutVibhav(): Promise<SyncState> {
  const cur = await readSyncState();
  if (cur.sessionId && cur.serverUrl) {
    await sendBlocks(cur).catch(() => {});
    await fetch(`${cur.serverUrl}/api/auth/logout`, {
      method: "POST",
      headers: { "X-Shuttle-Session": cur.sessionId },
    }).catch(() => {});
  }
  return writeSyncState({
    ...emptySyncState,
    serverUrl: cur.serverUrl,
  });
}

export async function pushAndPullSync(
  localSettings: Settings,
  erase?: string,
): Promise<{
  sync: SyncState;
  cloudSettings: Partial<Settings> | null;
}> {
  const cur = await readSyncState();
  if (!cur.sessionId || !cur.serverUrl) {
    return {
      sync: cur,
      cloudSettings: null,
    };
  }
  const headers = {
    "X-Shuttle-Session": cur.sessionId,
    "Content-Type": "application/json",
  };
  try {
    if (cur.serverUrl !== DEFAULT_SYNC_SERVER || !cur.account)
      throw Error("Sign in again with the configured Shuttle server.");
    const owner = cur.account.account_id;
    const h = await getHistory(owner);
    const blocked = await claimBlocks(owner);
    const key = "syncBase:" + owner;
    const base = (await chrome.storage.local.get(key))[key] as
      { revision: number; settings: Record<string, unknown> } | undefined;
    const settings = extractSyncableSettings(localSettings);
    const changes = Object.entries(settings).filter(
      ([k, v]) =>
        !base || JSON.stringify(v) !== JSON.stringify(base.settings[k]),
    );
    // Paired lists and the mode controlling its categories must move together.
    for (const pair of [
      ["categories", "adLevel"],
      ["blockedSites", "unblockedSites"],
    ] as const) {
      if (pair.some((field) => changes.some(([k]) => k === field)))
        for (const field of pair)
          if (!changes.some(([k]) => k === field))
            changes.push([field, settings[field]]);
    }
    const patch = Object.fromEntries(changes);
    const firstShare =
      h.share && !h.epoch && !erase && Object.keys(h.days).length > 0;
    const request = async () =>
      fetch(cur.serverUrl + "/api/sync", {
        headers,
        method: "PUT",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          protocol: 2,
          base: base?.revision || 0,
          blocked: { id: blocked.id, n: blocked.n, sent: blocked.sent },
          ...(!erase && changes.length ? { patch } : {}),
          ...(erase
            ? { activity: { id: h.id, erase } }
            : h.share
              ? {
                  activity: {
                    id: h.id,
                    name: h.name,
                    epoch: h.epoch,
                    days: h.epoch ? h.days : {},
                  },
                }
              : {}),
        }),
      });
    const response = await request();
    if (response.status === 401) {
      const sync = await writeSyncState({
        ...emptySyncState,
        error: "Session expired. Sign in again to resume sync.",
      });
      return {
        sync,
        cloudSettings: null,
      };
    }
    if (!response.ok)
      throw Error(
        "Sync unavailable (" + response.status + "). Retry Sync now.",
      );
    const payload = await response.json();
    if (
      payload.account?.account_id !== owner ||
      !Number.isInteger(payload.revision)
    )
      throw Error("Could not verify your sync account. Sign in again.");
    await confirmBlocks(owner, blocked, payload.blocked);
    if (h.share || erase) {
      if (!payload.activity?.epoch)
        throw Error("Activity update not confirmed.");
      if (firstShare) {
        h.epoch = payload.activity.epoch;
        await putHistory(h, owner);
        const upload = await fetch(cur.serverUrl + "/api/sync", {
          headers,
          method: "PUT",
          credentials: "omit",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          body: JSON.stringify({
            protocol: 2,
            activity: { id: h.id, name: h.name, epoch: h.epoch, days: h.days },
          }),
        });
        if (!upload.ok) throw Error("Activity upload failed. Retry Sync now.");
        const result = await upload.json();
        if (result.account?.account_id !== owner || !result.activity?.epoch)
          throw Error("Activity update not confirmed.");
        payload.activity = result.activity;
      }
      acceptHistory(h, payload.activity, erase);
      await putHistory(h, owner);
    }
    const merged = { ...settings, ...payload.settings };
    const selected = Object.fromEntries(
      Object.keys(settings).map((k) => [k, merged[k]]),
    );
    if (!erase)
      await chrome.storage.local.set({
        [key]: { revision: payload.revision, settings: selected },
      });
    const nextSync = await writeSyncState({
      ...cur,
      account: payload.account || cur.account,
      lastSync: new Date().toISOString(),
      status: "synced",
      error: "",
    });
    return {
      sync: nextSync,
      cloudSettings:
        !erase && JSON.stringify(selected) !== JSON.stringify(settings)
          ? selected
          : null,
    };
  } catch (err) {
    const errored = await writeSyncState({
      ...cur,
      status: "error",
      error:
        err instanceof TypeError
          ? "Sync offline. Shuttle will retry when connected."
          : (err as Error).message || "Sync failed.",
    });
    return {
      sync: errored,
      cloudSettings: null,
    };
  }
}
