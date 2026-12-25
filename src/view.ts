// The layout that the user chose. It belongs to this browser and does not sync.
import { useEffect, useState } from "react";

export type View = "simple" | "full";
/** Without a saved choice Shuttle was here before the simple layout. Keep every control on screen. */
type Saved = { view?: View; setup?: boolean };

export function useView() {
  const [saved, set] = useState<Saved>();
  useEffect(() => {
    void chrome.storage.local.get("ui").then((d) => set((d.ui as Saved) || {}));
    const listen = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && c.ui) set((c.ui.newValue as Saved) || {});
    };
    chrome.storage.onChanged.addListener(listen);
    return () => chrome.storage.onChanged.removeListener(listen);
  }, []);
  return {
    ready: !!saved,
    view: saved?.view || "full",
    setup: !!saved?.setup,
    save: (next: Saved) => chrome.storage.local.set({ ui: { ...saved, ...next } }),
  };
}

export type VpnState = { state: string; active: boolean; city?: string };
/** Follow the browser VPN without loading its whole panel. */
export function useVpnState(on: boolean) {
  const [vpn, set] = useState<VpnState>({ state: "Disconnected", active: false });
  useEffect(() => {
    if (!on) return;
    void chrome.runtime.sendMessage({ kind: "vpn-command", action: "status" }).then((r) => r?.state && set(r)).catch(() => {});
    const listen = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "session" && c.vpnView?.newValue) set(c.vpnView.newValue as VpnState);
    };
    chrome.storage.onChanged.addListener(listen);
    return () => chrome.storage.onChanged.removeListener(listen);
  }, [on]);
  return vpn;
}
