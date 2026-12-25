import { firefoxProxy } from "./firefoxProxy";
import { firefox } from "./target";

export const { settings, onProxyError } = firefox ? firefoxProxy() : (chrome.proxy as unknown as ReturnType<typeof firefoxProxy>);
/** Both stop WebRTC from going around the proxy. */
export const webRtcPolicy = (firefox ? "proxy_only" : "disable_non_proxied_udp") as "disable_non_proxied_udp";
/** The gateway refused to open a connection to a site. */
export const tunnelRefused = (error: string) => (firefox ? /^NS_ERROR_PROXY_/.test(error) : error.includes("TUNNEL_CONNECTION_FAILED"));
