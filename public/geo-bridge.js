(() => {
  if (!window.isSecureContext) {
    void chrome.storage.local.get("cosmetic").then(({cosmetic})=>{if(cosmetic?.on&&cosmetic.identity)return chrome.runtime.sendMessage({kind:"identity-document"})}).catch(()=>{});
    return;
  }
  const channel = "shuttle:geo:" + crypto.randomUUID();
  window.dispatchEvent(
    new CustomEvent("shuttle:geo:init", { detail: channel }),
  );
  let revision = 0, requested=false;
  async function refresh() {
    const ticket = ++revision;
    const {
      vpnGeoEnabled: enabled,
      vpnGeoState: g,
      vpnIntent,cosmetic,
    } = await chrome.storage.local.get([
      "vpnGeoEnabled",
      "vpnGeoState",
      "vpnIntent","cosmetic",
    ]);
    if (ticket !== revision) return;
    if (!requested && cosmetic?.on && cosmetic.identity && chrome.runtime?.id) {
      requested=true; void chrome.runtime.sendMessage({kind:"identity-document"}).catch(()=>{});
    }
    const host = location.hostname.toLowerCase().replace(/\.$/, "");
    let state = "off";
    if (enabled)
      state = !g?.direct?.includes(host) && !["shuttle.vibhav.app","shuttle.vibhavgpt.com"].includes(host) && vpnIntent && g?.node && Date.now() < g.until ? g.node : "hold";
    window.dispatchEvent(
      new CustomEvent(channel, {
        detail: JSON.stringify({state,until:g?.until,...(state===g?.node?{lat:g.lat,lon:g.lon}:{})}),
      }),
    );
  }
  const sync = () => refresh().catch(() => {
    window.dispatchEvent(new CustomEvent(channel,{detail:'{"state":"hold"}'}));
  });
  chrome.storage.onChanged.addListener((change, area) => {
    if (
      area === "local" &&
      ["vpnGeoEnabled", "vpnGeoState", "vpnIntent"].some((k) => k in change)
    )
      sync();
  });
  addEventListener("pageshow", sync);
  sync();
})();
