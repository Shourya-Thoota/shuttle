// The Firefox build has no VPN, because Firefox proxies work in another way. The build
// uses this file in place of vpnBrowser.ts.
export const securityEvent = async () => {};
export const editVpnBypass = async () => ({ error: "This build has no VPN." });
export const vpnCommand = async () => ({ state: "Disconnected", active: false });
export const discover = async () => {};
