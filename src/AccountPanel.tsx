import {DeviceLogin} from "./DeviceLogin";
import {allowAccount} from "./consent";
import {Notice} from "./Notice";
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_SYNC_SERVER,
  SYNC_ENABLED,
  type SyncState,
  vpnEntitlementFor,
} from "./sync";
import { VibhavLogo } from "./icons";
import { accountTotal, tallyKey } from "./tally";

/** The account's blocked total. It moves while pages load, and nothing shows before it is known. */
export function useAccountTotal(owner?: string) {
  const [known, setKnown] = useState<{ owner: string; total: number }>();
  useEffect(() => {
    if (!owner) return;
    let alive = true;
    const load = () =>
      void accountTotal(owner).then((total) => alive && setKnown({ owner, total })).catch(() => {});
    const listener = (c: Record<string, unknown>, area: string) => {
      if (area === "local" && (c.lifetimeBlocks || c.claimedBlocks || c[tallyKey(owner)])) load();
    };
    load();
    chrome.storage.onChanged.addListener(listener);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(listener);
    };
  }, [owner]);
  return known && known.owner === owner ? known.total : undefined;
}

export function AccountPanel({
  syncState,
  setSyncState,
  onNotice,
  onError,
  compact = false,
}: {
  syncState: SyncState;
  setSyncState: (next: SyncState) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const pollTimer = useRef<number | null>(null);
  const acct = syncState.account;
  const total = useAccountTotal(syncState.sessionId ? acct?.account_id : undefined);

  useEffect(() => {
    return () => {
      if (pollTimer.current) clearInterval(pollTimer.current);
    };
  }, []);

  if (!SYNC_ENABLED) {
    return (
      <section className="settingsCard accountCard" aria-label="Account and sync">
        <span className="pillBadge">100% Optional</span>
        <h2>Local-only build</h2>
        <p>
          This build runs completely locally without an account server. All ad
          blocking, privacy, and reading tools work offline.
        </p>
      </section>
    );
  }

  const startSignIn = async () => {
    setBusy(true);
    onError("");
    onNotice("");
    try {
      await allowAccount();
      const res = await chrome.runtime.sendMessage({
        kind: "vibhav-login-start",
        serverUrl: DEFAULT_SYNC_SERVER,
      });
      if (res?.error) throw new Error(res.error);
      if (res?.sync) setSyncState(res.sync);
      onNotice("Complete sign-in in the VibhavGPT tab that opened.");
    } catch (e) {
      onError((e as Error).message || "Could not start VibhavGPT sign-in.");
    } finally {
      setBusy(false);
    }
  };

  const syncNow = async () => {
    setBusy(true);
    onError("");
    onNotice("");
    try {
      const res = await chrome.runtime.sendMessage({ kind: "vibhav-sync-now" });
      if (res?.error) throw new Error(res.error);
      if (res?.sync) setSyncState(res.sync);
      if(res?.sync?.error)throw Error(res.sync.error);
      onNotice("Sync complete.");
    } catch (e) {
      onError((e as Error).message || "Sync failed.");
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    onError("");
    onNotice("");
    try {
      const res = await chrome.runtime.sendMessage({ kind: "vibhav-logout" });
      if (res?.error) throw new Error(res.error);
      if (res?.sync) setSyncState(res.sync);
      onNotice("Signed out of VibhavGPT.");
    } catch (e) {
      onError((e as Error).message || "Sign-out failed.");
    } finally {
      setBusy(false);
    }
  };

  const entitlement = vpnEntitlementFor(acct);

  if (!syncState.sessionId || !acct) {
    return (
      <section
        className={"settingsCard accountCard" + (compact ? " compact" : "")}
        aria-label="VibhavGPT Account"
      >
        {compact ? (
          <p className="mutedCopy">The same settings and filters in every browser, and a monthly VPN allowance. Everything else works without it.</p>
        ) : (<>
        <div className="accountHeadRow">
          <div>
            <span className="pillBadge">100% Optional</span>
            <h2>VibhavGPT Account</h2>
          </div>
        </div>
        <p>
          You never need an account to use Shuttle. Ad blocking, tracker
          blocking, Harmful Site Blocker and page tools all
          work locally without signing in.
        </p>
        <p className="mutedCopy">
          Sign in only if you want settings sync, one blocked total for all
          your browsers, or the optional Shuttle VPN.
        </p>
        </>)}
        {syncState.error && (
          <Notice warning title="Check settings" message={syncState.error}/>
        )}
        {!compact&&syncState.status!=="signing-in"&&<DeviceLogin key="request" signedIn={false}/>}
        <div className="accountActionRow">
          <button
            type="button"
            className="vibhavSignInBtn"
            disabled={busy || syncState.status === "signing-in"}
            onClick={startSignIn}
          >
            <VibhavLogo size={18} />
            <span>
              {syncState.status === "signing-in"
                ? "Waiting for VibhavGPT…"
                : "Sign in with VibhavGPT"}
            </span>
          </button>
        </div>
        {compact&&syncState.status!=="signing-in"&&<DeviceLogin key="request" signedIn={false}/>}
      </section>
    );
  }

  return (
    <section
      className={"settingsCard accountCard signedIn" + (compact ? " compact" : "")}
      aria-label="Connected VibhavGPT account"
    >
      <div className="accountProfileRow">
        <div className="accountIdentity">
          {acct.info.avatar_url ? (
            <img
              src={acct.info.avatar_url}
              alt=""
              width="42"
              height="42"
              className="accountAvatar"
            />
          ) : (
            <div className="accountAvatar fallback" aria-hidden="true">
              {(acct.info.name || acct.info.email || "V")[0].toUpperCase()}
            </div>
          )}
          <div>
            <strong>{acct.info.name || acct.info.email || "VibhavGPT Member"}</strong>
            <small>{acct.info.email || acct.account_id}</small>
          </div>
        </div>
        <span className="pillBadge accent">
          {(entitlement.plan || "free").toUpperCase()}
        </span>
      </div>

      {total !== undefined && (
        <div className="accountTotal">
          <strong>{total.toLocaleString()}</strong>
          <span>blocked on your account</span>
          <small>Every browser you sign in to adds to this number. It stays when you update or reinstall Shuttle.</small>
        </div>
      )}

      <dl className="accountMetaGrid">
        <div>
          <dt>Sync status</dt>
          <dd>
            {syncState.lastSync
              ? "Synced " + new Date(syncState.lastSync).toLocaleString(undefined,{dateStyle:"short",timeStyle:"short"})
              : "Connected"}
          </dd>
        </div>
        <div>
          <dt>VPN allowance</dt>
          <dd>
            {entitlement.monthlyGb != null
              ? entitlement.monthlyGb < 1
                ? Math.round(entitlement.monthlyGb * 1000) + " MB / mo"
                : entitlement.monthlyGb + " GB / mo"
              : "Free"}
          </dd>
        </div>
        <div>
          <dt>Device limit</dt>
          <dd>{entitlement.deviceLimit} {entitlement.deviceLimit === 1 ? "device" : "devices"}</dd>
        </div>
      </dl>

      {syncState.error && (
        <Notice warning title="Check settings" message={syncState.error}/>
      )}

      <p>Manage automatic sync and optional daily counts in <a href="#Activity">Activity</a>.</p>
      <div className="accountActionRow">
        <button type="button" className="btnPrimary" disabled={busy} onClick={syncNow}>
          {busy ? "Syncing…" : "Sync now"}
        </button>
        <button type="button" className="btnSecondary" disabled={busy} onClick={signOut}>
          Sign out
        </button>
      </div>
      {!compact&&<DeviceLogin key={acct.account_id} signedIn/>}
    </section>
  );
}
