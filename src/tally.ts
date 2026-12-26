// The account's count of blocked requests. It holds numbers only, never addresses.
// This browser counts for itself. The server adds only what it has not seen from
// this installation, so a repeated upload changes nothing and a new installation
// carries on from the account's total.
export type Tally = {
  /** This installation, for this account only. */
  id: string;
  /** What this installation counted for the account, and how much the server has confirmed. */
  n: number;
  sent: number;
  /** The account's total in the last answer from the server. */
  total: number;
};
export const tallyKey = (owner: string) => "accountBlocks:" + owner;
const whole = (x: unknown) => (Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : 0);
/** Blocks that no account has yet. A smaller count than before means the local count began again. */
const unclaimed = (all: unknown, claimed: unknown) => (whole(all) < whole(claimed) ? whole(all) : whole(all) - whole(claimed));

/** Give the account every block that this browser counted since the last time. */
export async function claimBlocks(owner: string): Promise<Tally> {
  const key = tallyKey(owner);
  const data = await chrome.storage.local.get([key, "lifetimeBlocks", "claimedBlocks"]);
  const old = data[key] as Tally | undefined;
  const more = unclaimed(data.lifetimeBlocks, data.claimedBlocks);
  const tally = { id: old?.id || crypto.randomUUID(), n: whole(old?.n) + more, sent: whole(old?.sent), total: whole(old?.total) };
  await chrome.storage.local.set({ [key]: tally, claimedBlocks: whole(data.lifetimeBlocks) });
  return tally;
}
/** Keep the server's answer to an upload of this tally. A server without the count sends none. */
export async function confirmBlocks(owner: string, tally: Tally, total: unknown) {
  if (!Number.isSafeInteger(total) || (total as number) < 0) return;
  await chrome.storage.local.set({ [tallyKey(owner)]: { ...tally, sent: tally.n, total } });
}
/** The account's total right now, with the blocks that wait for the next sync. */
export async function accountTotal(owner: string) {
  const key = tallyKey(owner);
  const data = await chrome.storage.local.get([key, "lifetimeBlocks", "claimedBlocks"]);
  const t = data[key] as Tally | undefined;
  return whole(t?.total) + Math.max(0, whole(t?.n) - whole(t?.sent)) + unclaimed(data.lifetimeBlocks, data.claimedBlocks);
}
