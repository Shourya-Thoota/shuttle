import { browserName } from "./target";
import { DEFAULT_SYNC_SERVER } from "./sync";

export type VpnUsage = {
  plan: string;
  name?: string;
  highSpeedBytes: number;
  normalKbps: number | null;
  afterKbps: number | null;
  devices: number;
  sessions?: number;
  bytes: number;
  remaining: number;
  included?:number; purchased?:number;
  percent: number;
  speedKbps: number | null;
  reset: string;
};

export type VpnDevice = {
  id: string;
  label: string;
  platform: string;
  last_seen: string | null;
  created_at: string;
  authorized: boolean;rates?:number[];sample_at?:string;sample_age_ms?:number;measured_node?:string;confirmed?:number;
  bytes: string;
};

export type VpnSecurityAlert = {
  action: string;
  at: string;
};

export type VpnStatus = {
  locations?:{id:string;latency?:number;lat?:number;lon?:number;instance?:string;serviceStart?:string;serviceEnd?:string;serviceNote?:string;retireAt?:string;explanation?:string;replacement?:string;country?:string;name?:string;region?:string;premium?:boolean;full?:boolean;maintenance?:boolean;exhausted?:boolean;city:string;available:boolean;restricted?:boolean;locked?:boolean;packOnly?:boolean;utilization?:number|null;headroom?:number}[];
  usage: VpnUsage;
  devices: VpnDevice[];
  version: string;
  accepted: boolean;
  restricted: boolean;
  verificationRequired: boolean;
  available: boolean;
  capacityExhausted: boolean;
  securityAlerts: VpnSecurityAlert[];
  enrollmentMode: string;
  consumption: {
    confirmed: number;
    reduced: number;
  };
  pendingReservation: number;
  sessionCapacityReached: boolean;
  enrollment: boolean;
};

export type BrowserVpnState = {
  node?:string;city?:string;
  state: string;
  active: boolean;
  ip?: string;
  since?: number;
  detail?: string;
  checked?: number;
  latency?: number;
  error?: string;
};

export type VpnDeviceIdentity = {
  id: string;
  proof: string;
};

export const VPN_REPORT_REASONS = [
  "network",
  "threat",
  "policy",
  "unknown",
] as const;

export type VpnReportReason = (typeof VPN_REPORT_REASONS)[number];

export type OrbitState =
  | "signed-out"
  | "disconnected"
  | "connecting"
  | "verifying"
  | "reconnecting"
  | "connected"
  | "disconnecting"
  | "hold"
  | "warning"
  | "error";

type BadgeTone = "muted" | "info" | "live" | "warn" | "danger";

type VpnPresentation = {
  orbitState: OrbitState;
  statusText: string;
  badgeTone: BadgeTone;
  isConnected: boolean;
  isBusy: boolean;
  canDisconnect: boolean;
  verifiedIp: string | null;
};

const PLAN_LABELS: Record<string, string> = {
  free: "Free",
  plus: "Plus",
  pro: "Pro",
  max: "Max",
};

const DOMAIN_PATTERN =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;

export function planDisplayName(usage?: Pick<VpnUsage, "plan" | "name"> | null): string {
  if (!usage) return "";
  if (usage.name) return usage.name;
  return PLAN_LABELS[usage.plan] || usage.plan || "Free";
}

export function formatVpnBytes(bytes: number): string {
  const safe = Math.max(0, Number(bytes || 0));
  if (safe >= 1e9) {
    return (safe / 1e9).toFixed(safe >= 1e10 ? 1 : 2) + " GB";
  }
  if (safe >= 1e6) {
    return Math.round(safe / 1e6) + " MB";
  }
  if (safe >= 1e3) {
    return Math.round(safe / 1e3) + " KB";
  }
  return Math.round(safe) + " B";
}

export function formatVpnSpeed(kbps: number | null | undefined): string {
  if (kbps === null) return "Uncapped";
  if (kbps === undefined || !Number.isFinite(kbps)) return "Unavailable";
  if (kbps === 0) return "Paused at limit";
  return kbps >= 1000 ? `${kbps / 1000} Mbps` : `${kbps} Kbps`;
}

export function assertTrustedVpnServer(
  serverUrl: string | undefined,
  expectedServer: string = DEFAULT_SYNC_SERVER,
): string {
  const expected = expectedServer.trim().replace(/\/+$/, "");
  const actual = (serverUrl || "").trim().replace(/\/+$/, "");
  if (!expected || !expected.startsWith("https://")) {
    throw new Error("Shuttle VPN requires the trusted HTTPS production server.");
  }
  if (!actual || actual !== expected) {
    throw new Error("VPN requests are restricted to the trusted Shuttle server.");
  }
  let expectedOrigin: string;
  let actualOrigin: string;
  try {
    expectedOrigin = new URL(expected).origin;
    actualOrigin = new URL(actual).origin;
  } catch {
    throw new Error("Invalid Shuttle server URL.");
  }
  if (actualOrigin !== expectedOrigin) {
    throw new Error("VPN requests are restricted to the trusted Shuttle origin.");
  }
  return expected;
}

export class VpnApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "VpnApiError";
    this.status = status;
  }
}

export async function vpnApiRequest<T>(
  path: string,
  options: {
    sessionId: string;
    serverUrl: string;
    expectedServer?: string;
    body?: Record<string, unknown>;
    signal?: AbortSignal;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
  },
): Promise<T> {
  if (!options.sessionId) {
    throw new VpnApiError("Sign in with VibhavGPT to use Shuttle VPN.", 401);
  }
  const base = assertTrustedVpnServer(
    options.serverUrl,
    options.expectedServer ?? DEFAULT_SYNC_SERVER,
  );
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 8000;
  const timer = setTimeout(() => controller.abort(new Error("Request timed out.")), timeoutMs);
  const onParentAbort = () => controller.abort(options.signal?.reason);
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw new DOMException("Aborted", "AbortError");
    }
    options.signal.addEventListener("abort", onParentAbort, { once: true });
  }
  try {
    const fetcher = options.fetchImpl ?? fetch;
    const response = await fetcher(`${base}/api/vpn/${path.replace(/^\/+/, "")}`, {
      method: options.body ? "POST" : "GET",
      headers: {
        "X-Shuttle-Session": options.sessionId,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      redirect: "error",
      cache: "no-store",
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      throw new VpnApiError(
        data.error || `VPN request failed (${response.status}).`,
        response.status,
      );
    }
    return data as T;
  } catch(e){
    if(e instanceof TypeError)throw Error("Cannot reach Shuttle. Check your connection and try again.");
    throw e;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onParentAbort);
  }
}

export function consentPayload(version: string) {
  return {
    version,
    terms: true,
    privacy: true,
    acceptable: true,
    fair: true,
  };
}

export function registerPayload(
  identity: VpnDeviceIdentity,
  label: string,
  platform: string,
) {
  return {
    device: identity.id,
    proof: identity.proof,
    label: label.trim().slice(0, 60) || browserName,
    platform: platform.trim().slice(0, 80),
  };
}

export function renamePayload(deviceId: string, label: string) {
  return {
    device: deviceId,
    label: label.trim().slice(0, 60),
  };
}

export function removePayload(deviceId: string) {
  return {
    device: deviceId,
  };
}

export function disconnectPayload(deviceId: string) {
  return {
    device: deviceId,
  };
}

export function preferPayload(deviceId: string) {
  return {
    device: deviceId,
  };
}

export function isValidReportDomain(raw: string): boolean {
  const domain = raw.trim().toLowerCase();
  return domain.length <= 253 && DOMAIN_PATTERN.test(domain);
}

export function reportPayload(
  domain: string,
  reason: VpnReportReason,
  details: string,
) {
  const cleanDomain = domain.trim().toLowerCase();
  if (!isValidReportDomain(cleanDomain)) {
    throw new Error("Enter a valid domain name (for example, example.com).");
  }
  if (!VPN_REPORT_REASONS.includes(reason)) {
    throw new Error("Choose a valid report category.");
  }
  return {
    domain: cleanDomain,
    reason,
    details: details.trim().slice(0, 500),
    consent: true as const,
  };
}

export function mapVpnPresentation(params: {
  signedIn: boolean;
  local: BrowserVpnState;
  status: VpnStatus | null;
  identity: VpnDeviceIdentity | null;
  error?: string;
}): VpnPresentation {
  const { signedIn, local, status, identity, error } = params;
  if (!signedIn) {
    return {
      orbitState: "signed-out",
      statusText: "Disconnected",
      badgeTone: "muted",
      isConnected: false,
      isBusy: false,
      canDisconnect: false,
      verifiedIp: null,
    };
  }

  const state = local.state || "Disconnected";
  const canDisconnect = Boolean(
    local.active ||
      state === "Connected" ||
      state === "Connecting" ||
      state === "Reconnecting" ||
      state === "Proxy held" ||
      state === "Connection unverified" ||
      state === "Session expired" ||
      state === "Proxy conflict" ||
      state === "Privacy setting conflict" ||
      state === "Recovery needed",
  );

  // Local browser connection states take precedence so we never misreport live tunnel state.
  if (state === "Connected" && !local.ip) {
    return { orbitState: "warning", statusText: "Connection unverified", badgeTone: "warn",
      isConnected: false, isBusy: false, canDisconnect: true, verifiedIp: null };
  }
  if (state === "Proxy held") {
    return {
      orbitState: "hold",
      statusText: "Proxy held",
      badgeTone: "warn",
      isConnected: false,
      isBusy: false,
      canDisconnect: true,
      verifiedIp: null,
    };
  }
  if (
    state === "Connection unverified" ||
    state === "Session expired" ||
    state === "Proxy conflict" ||
    state === "Privacy setting conflict" ||
    state === "Recovery needed"
  ) {
    return {
      orbitState: "error",
      statusText: state,
      badgeTone: "danger",
      isConnected: false,
      isBusy: false,
      canDisconnect: true,
      verifiedIp: null,
    };
  }
  if (state === "Disconnecting") {
    return {
      orbitState: "disconnecting",
      statusText: "Disconnecting…",
      badgeTone: "info",
      isConnected: false,
      isBusy: true,
      canDisconnect: false,
      verifiedIp: null,
    };
  }
  if (state === "Connecting") {
    return {
      orbitState: "connecting",
      statusText: "Connecting…",
      badgeTone: "info",
      isConnected: false,
      isBusy: true,
      canDisconnect: true,
      verifiedIp: null,
    };
  }
  if(state==="Verifying")return {orbitState:"verifying",statusText:"Verifying…",badgeTone:"info",isConnected:false,isBusy:true,canDisconnect:true,verifiedIp:null};
  if (state === "Reconnecting") {
    return {
      orbitState: "reconnecting",
      statusText: "Reconnecting…",
      badgeTone: "info",
      isConnected: false,
      isBusy: true,
      canDisconnect: true,
      verifiedIp: null,
    };
  }
  if (state === "Connected" && local.ip) {
    const reducedSpeed = Boolean(
      status && status.usage.remaining <= 0 && status.usage.afterKbps,
    );
    return {
      orbitState: "connected",
      statusText: reducedSpeed ? "Connected · Reduced speed" : "Connected",
      badgeTone: reducedSpeed ? "warn" : "live",
      isConnected: true,
      isBusy: false,
      canDisconnect: true,
      verifiedIp: local.ip,
    };
  }

  // Disconnected — reflect server/account state truthfully.
  if (error) {
    return {
      orbitState: "error",
      statusText: "Unavailable",
      badgeTone: "danger",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  if (!status) {
    return {
      orbitState: "disconnected",
      statusText: "Loading…",
      badgeTone: "muted",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  if (status.restricted) {
    return {
      orbitState: "error",
      statusText: "Account restricted",
      badgeTone: "danger",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  if (status.verificationRequired) {
    return {
      orbitState: "warning",
      statusText: "Verification required",
      badgeTone: "warn",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  if (!status.available) {
    return {
      orbitState: "warning",
      statusText:
        status.enrollmentMode === "disabled" ? "Enrollment closed" : "VPN unavailable",
      badgeTone: "warn",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  if (status.capacityExhausted) {
    return {
      orbitState: "warning",
      statusText: "Server capacity reached",
      badgeTone: "warn",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  if (status.sessionCapacityReached) {
    return {
      orbitState: "warning",
      statusText: "VPN at session capacity",
      badgeTone: "warn",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  if (!status.accepted) {
    return {
      orbitState: "warning",
      statusText: "Agreements needed",
      badgeTone: "warn",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  const hardCutoff = status.usage.remaining <= 0 && !status.usage.afterKbps;
  if (hardCutoff) {
    return {
      orbitState: "warning",
      statusText: "Monthly allowance used",
      badgeTone: "warn",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  const downgradeNeeded = status.devices.length > status.usage.devices;
  const currentRegistered = identity
    ? status.devices.some((d) => d.id === identity.id)
    : false;
  if (downgradeNeeded) {
    return {
      orbitState: "warning",
      statusText: "Choose active devices",
      badgeTone: "warn",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  if (!currentRegistered) {
    return {
      orbitState: "disconnected",
      statusText: "Browser not registered",
      badgeTone: "muted",
      isConnected: false,
      isBusy: false,
      canDisconnect,
      verifiedIp: null,
    };
  }
  return {
    orbitState: "disconnected",
    statusText: "Disconnected",
    badgeTone: "muted",
    isConnected: false,
    isBusy: false,
    canDisconnect,
    verifiedIp: null,
  };
}

export type LocationId=string
export function recommended(status:Pick<VpnStatus,"locations"|"usage">,times:Partial<Record<LocationId,number>>,exclude?:LocationId,mode="Balanced",anchor=""){
 const options=status.locations?.filter(n=>n.id!==exclude && n.available && !n.locked && !n.packOnly && (status.usage.plan!=="free"||n.premium===false||n.packOnly===false))||[];
 const ref=status.locations?.find(n=>n.instance===anchor);
 const cost=(n:typeof options[number])=>{
   const delay=times[n.id]??n.latency??500;
   const capacity=200*(n.utilization??0.5)+150*(1-(n.headroom??0.5));
   if(mode==="Fastest")return delay;
   if(mode==="Capacity")return capacity;
   if(mode==="Closest"&&ref?.lat!=null&&ref.lon!=null){
     if(n.lat==null||n.lon==null)return Infinity;
     const rad=Math.PI/180;
     return Math.sin((n.lat-ref.lat)*rad/2)**2+Math.cos(n.lat*rad)*Math.cos(ref.lat*rad)*Math.sin((n.lon-ref.lon)*rad/2)**2;
   }
   return delay+capacity;
 };
 return options.sort((a,b)=>cost(a)-cost(b))[0]?.id
}
