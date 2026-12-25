(() => {
  if (!window.isSecureContext) return;
  const channel = "shuttle:geo:" + crypto.randomUUID();
  window.dispatchEvent(
    new CustomEvent("shuttle:geo:init", { detail: channel }),
  );
  let revision = 0;
  async function refresh() {
    const ticket = ++revision;
    const {
      vpnGeoEnabled: enabled,
      vpnGeoState: g,
      vpnIntent,
    } = await chrome.storage.local.get([
      "vpnGeoEnabled",
      "vpnGeoState",
      "vpnIntent",
    ]);
    if (ticket !== revision) return;
    const host = location.hostname.toLowerCase().replace(/\.$/, "");
    let state = "off";
    if (
      enabled &&
      (vpnIntent || g) &&
      !g?.direct?.includes(host) &&
      host !== "shuttle.vibhavgpt.com"
    )
      state = g?.node && Date.now() < g.until ? g.node : "hold";
    window.dispatchEvent(
      new CustomEvent(channel, {
        detail: JSON.stringify({state,until:g?.until,...(state===g?.node?{lat:g.lat,lon:g.lon}:{})}),
      }),
    );
  }
  chrome.storage.onChanged.addListener((change, area) => {
    if (
      area === "local" &&
      ["vpnGeoEnabled", "vpnGeoState", "vpnIntent"].some((k) => k in change)
    )
      void refresh();
  });
  addEventListener("pageshow", refresh);
  void refresh();
})();
