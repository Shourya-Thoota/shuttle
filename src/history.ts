import { browserName } from "./target";
export type Days = Record<string, number[]>;
export type Activity = {
  id: string;
  name: string;
  since: number;
  share: boolean;
  epoch?: string;
  days: Days;
  others: Record<string, { name: string; days: Days }>;
  syncPaused?: boolean;
};
export function historyKey(account?: string) {
  return account ? "activity:account:" + account : "activity:local";
}
function prune(days: Days) {
  const cutoff = Date.now() - 30 * 86400000;
  for (const day of Object.keys(days))
    if (Date.parse(day) <= cutoff) delete days[day];
}
export async function getHistory(account?: string): Promise<Activity> {
  const key = historyKey(account);
  const data = (await chrome.storage.local.get(key))[key] as
    Activity | undefined;
  if (data) {
    prune(data.days);
    for (const d of Object.values(data.others)) prune(d.days);
    return data;
  }
  const id = crypto.randomUUID();
  return {
    id,
    name: browserName + " " + id.slice(0, 4),
    since: 0,
    share: false,
    days: {},
    others: {},
  };
}
export async function putHistory(h: Activity, account?: string) {
  await chrome.storage.local.set({ [historyKey(account)]: h });
}
export function acceptHistory(
  h: Activity,
  server: { epoch: string } & { devices: Activity["others"] },
  erase?: string,
) {
  const reset =
    (h.epoch && h.epoch !== server.epoch && !server.devices[h.id]) ||
    erase === h.id ||
    erase === "all";
  if (reset) {
    h.days = server.devices[h.id]?.days || {};
    if (h.since) h.since = Date.now();
  }
  h.epoch = server.epoch;
  h.others = h.share ? { ...server.devices } : {};
  delete h.others[h.id];
}
