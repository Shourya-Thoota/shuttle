import { onProxyError, settings, tunnelRefused, webRtcPolicy } from "./proxy";
import { hostname } from "./state";
import { DEFAULT_SYNC_SERVER, readSyncState } from "./sync";
import {recommended,type LocationId as NodeId} from "./vpnClient";
const nodeId=(id:string)=>/^[a-z]{2}[0-9]{1,5}$/.test(id);
const gatewayHost = (node: NodeId) => {
 if(!nodeId(node))throw Error("Invalid gateway identity.");
 return node+".shuttle.vibhavgpt.com";
};
const supported = (host: string) =>
  /^[a-z]{2}[0-9]{1,5}[.]shuttle[.]vibhavgpt[.]com$/.test(host);
const alarm = "shuttle-vpn-health";
const storage = chrome.storage.session;
type Credential = {
  node: NodeId;
  instance?:string;
  session: string;
  secret: string;
  exit?:string;city?:string;lat?:number;lon?:number;
  expires: string;
  requestId?: string;
  loginBinding?: string;
  device: string;
  account: string;
};
type Result = {
  node?: NodeId;
  state: string;
  active: boolean;
  ip?: string;
  since?: number;
  detail?: string;
  checked?: number;
  latency?: number;
};
const off: Result = { state: "Disconnected", active: false };
let records = Promise.resolve();
export function securityEvent(kind: string) {
  records = records
    .then(async () => {
      const events = ((await storage.get("securityEvents")).securityEvents ||
        []) as { kind: string; at: number }[];
      if (events[0]?.kind === kind && Date.now() - events[0].at < 30000) return;
      await storage.set({
        securityEvents: [{ kind, at: Date.now() }, ...events].slice(0, 30),
      });
    })
    .catch(() => {});
}
let work: Promise<unknown> = Promise.resolve();
function one<T>(fn: () => Promise<T>) {
  const next = work.then(fn, fn);
  work = next.catch(() => {});
  return next;
}
// This test lives on an otherwise legitimate HTTPS origin. The proxy only sees the host.
const testRuleId = 2147483646;
const phishingCheck =
  "^https://www[.]amtso[.]org[.]?(/check-desktop-phishing-page)/?([?].*)?$";
async function setTestRule(active: boolean) {
  const dnr = chrome.declarativeNetRequest;
  if (!dnr?.updateSessionRules) return;
  await dnr.updateSessionRules({
    removeRuleIds: [testRuleId],
    addRules: active
      ? [
          {
            id: testRuleId,
            priority: 1000000,
            action: {
              type: "redirect",
              redirect: { extensionPath: "/vpn-test.html" },
            },
            condition: {
              regexFilter: phishingCheck,
              isUrlFilterCaseSensitive: true,
              resourceTypes: [
                "main_frame",
              ],
            },
          },
        ]
      : [],
  });
}
function directHost(input: string) {
  const name = hostname(input);
  if (
    [
      "api.ipify.org","checkip.amazonaws.com",

      new URL(DEFAULT_SYNC_SERVER).hostname,
      "www.amtso.org",
      "amtso.org",
    ].includes(name) ||
    supported(name)||name.endsWith(".invalid")
  )
    throw Error("This host is reserved for Shuttle or protection checks.");
  return name;
}
async function listFor(account: string) {
  const key = "vpnDirect:" + account;
  const entries = (await chrome.storage.local.get(key))[key];
  return Array.isArray(entries) ? entries.map(directHost) : ([] as string[]);
}
async function applyProxy(list: string[], node: NodeId) {
  const host = gatewayHost(node);
  const bypassList = [new URL(DEFAULT_SYNC_SERVER).hostname, ...list];
  await settings.set({
    scope: "regular",
    value: {
      mode: "fixed_servers",
      rules: {
        singleProxy: { scheme: "https", host, port: 443 },
        bypassList,
      },
    },
  });
  const applied = await settings.get({ incognito: false });
  const actual = applied.value.rules?.bypassList || [];
  if (
    !(await owns()) ||
    applied.value.rules?.singleProxy?.host !== host ||
    actual.length !== bypassList.length ||
    bypassList.some((h) => !actual.includes(h))
  )
    throw Error("The browser could not confirm the VPN bypass list.");
}
export function editVpnBypass(
  owner: string,
  entry: string,
  remove: boolean,
  change = "",
  old = "",
) {
  return one(async () => {
    const sync = await readSyncState();
    if (!owner || sync.account?.account_id !== owner || !sync.sessionId)
      throw Error("Account changed. Reopen VPN settings.");
    const key = "vpnPaused:" + owner,
      previous = await listFor(owner);
    const paused = (
      ((await chrome.storage.local.get(key))[key] as string[]) || []
    ).map(directHost);
    const value = change === "clear" ? "" : directHost(entry);
    const drop = old ? directHost(old) : value;
    const list =
      change === "clear"
        ? []
        : previous.filter((x) => x !== drop && x !== value);
    const disabled =
      change === "clear" ? [] : paused.filter((x) => x !== drop && x !== value);
    if (value && !remove) (change === "pause" ? disabled : list).push(value);
    if (list.length + disabled.length > 100) throw Error("Up to 100 sites.");
    if (list.length > 100) throw Error("Remove a site before adding another.");
    const c = (await storage.get("vpnCredential")).vpnCredential as
      Credential | undefined;
    const active = !!c && (await owns());
    if (!active && (await owns(true)))
      throw Error("Disconnect the held proxy before editing exceptions.");
    if (active && (c.account !== owner || !(await sameLogin(c))))
      throw Error("Reconnect with this account first.");
    try {
      if (active) await applyProxy(list, c.node);
      await chrome.storage.local.set({
        ["vpnDirect:" + owner]: list,
        ...(active
          ? {
              vpnGeoState: {
                ...((await chrome.storage.local.get("vpnGeoState"))
                  .vpnGeoState as object),
                direct: list,
              },
            }
          : {}),
        [key]: disabled,
      });
      return { list, disabled };
    } catch (e) {
      if (active && (await owns())) await applyProxy(previous, c.node);
      throw e;
    }
  });
}
async function badge(state: string, node = "") {
  const live = state === "Connected",
    off = state === "Disconnected";
  const on = (await chrome.storage.local.get("state")).state as
    { on?: boolean } | undefined;
  await chrome.action?.setBadgeBackgroundColor?.({
    color: live ? "#65e2b5" : off ? "#2455c7" : "#f0b451",
  });
  await chrome.action?.setBadgeText?.({
    text: live ? "VPN" : off ? (on?.on === false ? "OFF" : "") : "…",
  });
  await chrome.action?.setTitle?.({
    title: off
      ? "Shuttle · Browsing protection " + (on?.on === false ? "off" : "on")
      : "Shuttle VPN · " + state + (live ? " · " + node.toUpperCase() : ""),
  });
}
async function show(state: string, detail = "", extra: Partial<Result> = {}) {
  if (
    [
      "Connection unverified",
      "Session expired",
      "Proxy conflict",
      "Privacy setting conflict",
      "Recovery needed",
    ].includes(state)
  ) {
    await chrome.storage.local.set({
      vpnRecovery: "VPN protection could not be verified. " + detail,
    });
  } else if (state === "Connected") {
    await chrome.storage.local.remove("vpnRecovery");
  }
  {
    try {
      await setTestRule(state === "Connected");
    } catch {
      console.warn("Could not change AMTSO test rule.");
    }
  }
  const c = (await storage.get("vpnCredential")).vpnCredential as
    Credential | undefined;
  const node = c?.node;
  const value = {
    node,city:c?.city,
    state,
    detail,
    active: state !== "Disconnected",
    ...extra,
  };
  await storage.set({ vpnView: value });
  await chrome.storage.local.set({
    vpnGeoState:
      state === "Disconnected"
        ? null
        : {
            node: state === "Connected" ? node : null,lat:c?.lat,lon:c?.lon,
            until: Math.min(
              (extra.checked || 0) + 45000,
              Date.parse(c?.expires || "") || 0,
            ),
            direct: c ? await listFor(c.account) : [],
          },
  });
  await badge(state, node).catch(() => {});
  return value;
}
async function owns(includeHold = false, expected?: NodeId) {
  const s = await settings.get({ incognito: false });
  const p = s.value?.rules?.singleProxy;
  return (
    s.levelOfControl === "controlled_by_this_extension" &&
    s.value.mode === "fixed_servers" &&
    ((!!p &&
      (expected ? p?.host === gatewayHost(expected) : supported(p?.host))) ||
      (includeHold && p?.host === "shuttle-hold.invalid")) &&
    p.port === 443 &&
    p.scheme === "https"
  );
}
async function api(path: string, body: unknown) {
  const sync = await readSyncState();
  if (
    !sync.sessionId ||
    !DEFAULT_SYNC_SERVER.startsWith("https://") ||
    sync.serverUrl !== DEFAULT_SYNC_SERVER
  )
    throw Error("Sign in to Shuttle in Account & Sync.");
  const send=()=>fetch(DEFAULT_SYNC_SERVER + "/api/vpn/" + path, {
    method:path==="status"?"GET":"POST",
    body:path==="status"?undefined:JSON.stringify(body),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers: {
      "Content-Type": "application/json",
      "X-Shuttle-Session": sync.sessionId,
    },
  });
  let response:Response;
  try{response=await send()}catch{
    // Never replay a new session when the first response may have been lost.
    if(path!=="status"&&!(path==="renew"&&(body as Credential)?.requestId))throw Error("Cannot reach Shuttle. Check your connection and try again.");
    await new Promise(resolve=>setTimeout(resolve,600));
    if((await readSyncState()).sessionId!==sync.sessionId)throw Error("Account changed. Reconnect to continue.");
    response=await send().catch(()=>{throw Error("Shuttle is unreachable. Check your internet connection.")});
  }
  const data = await response.json().catch(()=>{throw Error("Shuttle returned an invalid response. Try again shortly.")});
  if (!response.ok)
    throw Object.assign(Error(data.error || "Service unavailable."), {
      status: response.status,
    });
  return data;
}
async function getIdentity() {
  const sync = await readSyncState();
  if (!sync.account?.account_id) throw Error("Sign in first.");
  const account = sync.account.account_id,
    key = "vpn-install:" + account;
  const identity = (await chrome.storage.local.get(key))[key] as
    { id: string; proof: string } | undefined;
  if (!identity) throw Error("Register this browser under Manage devices.");
  return { account, device: identity.id, proof: identity.proof };
}
async function verify(c: Credential, since: number, backup=false) {
  const exit = c.exit;
  if(!exit)throw Error("Missing verified gateway exit.");
  if (
    (await chrome.privacy.network.webRTCIPHandlingPolicy.get({})).value !==
    webRtcPolicy
  )
    throw Error("A browser policy prevents the WebRTC privacy setting.");
  if (!(await owns()))
    throw Error("A browser policy or another extension controls the proxy.");
  const start = performance.now();
  const response = await fetch(
    (backup?"https://checkip.amazonaws.com/?shuttle=":"https://api.ipify.org/?format=json&shuttle=") + crypto.randomUUID(),
    {
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    },
  ).catch(()=>{throw Error("Exit check timed out or was blocked. Check the network and reconnect.")});
  if(!response.ok)throw Error("Exit verification service unavailable.");
  if (
    (backup?(await response.text()).trim():(await response.json()).ip) !== exit ||
    !(await sameLogin(c)) ||
    !(await owns(false, c.node)) ||
    Date.parse(c.expires) <= Date.now()
  )
    throw Error("VPN exit IP could not be verified.");
  const latency = Math.max(1, Math.round(performance.now() - start));
  await storage.set({
    ["vpnTime:" + c.node]: { latency, at: Date.now(),instance:c.instance },
  });
  return show("Connected", "", {
    ip: exit,
    since,
    checked: Date.now(),
    latency,
  });
}
async function binding(login: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(login),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
async function sameLogin(c: Credential) {
  const sync = await readSyncState();
  return (
    !!sync.sessionId &&
    sync.serverUrl === DEFAULT_SYNC_SERVER &&
    sync.account?.account_id === c.account &&
    (!c.loginBinding || c.loginBinding === (await binding(sync.sessionId)))
  );
}
async function disconnect(reason = "", remote = true, allowHold = true) {
  const { vpnCredential: c } = (await storage.get("vpnCredential")) as {
    vpnCredential?: Credential;
  };
  await show("Disconnecting");
  // Both settings must be attempted even if one API is rejected. clear() releases only our own layer.
  await storage.remove("vpnCredential");
  if (
    reason &&
    allowHold &&
    (await chrome.storage.local.get("vpnHoldOnLoss")).vpnHoldOnLoss &&
    (await owns(true))
  ) {
    const { vpnHandle } = await chrome.storage.local.get("vpnHandle");
    await settings.set({
      scope: "regular",
      value: {
        mode: "fixed_servers",
        rules: {
          singleProxy: {
            scheme: "https",
            host: "shuttle-hold.invalid",
            port: 443,
          },
          bypassList: [
            new URL(DEFAULT_SYNC_SERVER).hostname,
            ...(c
              ? await listFor(c.account)
              : await listFor((vpnHandle as Credential)?.account || "")),
          ],
        },
      },
    });
    const sync = await readSyncState();
    const handle =
      c ||
      (vpnHandle as
        Pick<Credential, "device" | "session" | "account"> | undefined);
    if (handle && sync.account?.account_id === handle.account) {
      try {
        await api("disconnect", {
          device: handle.device,
          session: handle.session,
        });
        await chrome.storage.local.remove("vpnHandle");
      } catch {
        /* Retry on the health alarm. */
      }
    }
    await chrome.alarms.create(alarm, { periodInMinutes: 0.5 });
    const detail =
      "VPN protection is unverified. New supported requests use an unavailable proxy. Existing connections may continue until server revocation. Reconnect or choose Disconnect.";
    securityEvent("Connection protection held");
    await chrome.storage.local.set({ vpnRecovery: detail, vpnIntent: true });

    return show("Proxy held", detail);
  }
  const results = await Promise.allSettled([
    settings.clear({ scope: "regular" }),
    chrome.privacy.network.webRTCIPHandlingPolicy.clear({ scope: "regular" }),
    chrome.alarms.clear(alarm),
  ]);
  const saved = (await chrome.storage.local.get("vpnHandle")).vpnHandle as
    Pick<Credential, "device" | "session" | "account"> | undefined;
  const handle = c || saved;
  if (
    remote &&
    handle &&
    (await readSyncState()).account?.account_id === handle.account
  ) {
    try {
      await api("disconnect", {
        device: handle.device,
        session: handle.session,
      });
      await chrome.storage.local.remove("vpnHandle");
    } catch {
      reason +=
        (reason ? " " : "") +
        "Check Manage devices to confirm server revocation.";
    }
  }
  if (results.slice(0, 2).some((r) => r.status === "rejected")) {
    await chrome.storage.local.set({ vpnIntent: true });
    return show(
      "Recovery needed",
      "Shuttle could not release a browser setting. Try Disconnect again or turn Shuttle off on the extensions page.",
    );
  }
  await chrome.storage.local.remove("vpnIntent");
  await chrome.storage.local.set({ vpnRecovery: reason });
  return show("Disconnected", reason);
}
async function reconcile() {
  const intent = (await chrome.storage.local.get("vpnIntent")).vpnIntent;
  const c = (await storage.get("vpnCredential")).vpnCredential as
    Credential | undefined;
  if (
    !intent &&
    !c &&
    !(await owns()) &&
    (await chrome.privacy.network.webRTCIPHandlingPolicy.get({}))
      .levelOfControl !== "controlled_by_this_extension"
  ) {
    await setTestRule(false).catch(() => {});
    await chrome.storage.local.remove("vpnGeoState");
    await badge("Disconnected").catch(() => {});
    return off;
  }
  if (
    intent &&
    !c &&
    (await owns(true)) &&
    (await chrome.storage.local.get("vpnHoldOnLoss")).vpnHoldOnLoss
  ) {
    const owner = (await chrome.storage.local.get("vpnHandle")).vpnHandle as
      Credential | undefined;
    if (!owner && !(await owns()))
      return show(
        "Proxy held",
        "Protection held. Reconnect or disconnect to restore ordinary routing.",
      );
  }
  if (
    !intent ||
    !c || !c.node || !nodeId(c.node) ||
    !(await sameLogin(c)) ||
    (Date.parse(c.expires) <= Date.now() && !c.requestId)
  )
    return disconnect(
      "VPN disconnected. Your previous browser settings were restored. Sign in and reconnect to use the VPN.",
      true,
    );
  if (!(await owns())) {
    const level = (await settings.get({ incognito: false }))
      .levelOfControl;
    if (level === "controllable_by_this_extension")
      await applyProxy(await listFor(c.account), c.node);
    else
      return show(
        "Proxy conflict",
        "Another extension or policy controls routing. Check the browser settings.",
      );
  }
  if (
    (await chrome.privacy.network.webRTCIPHandlingPolicy.get({})).value !==
    webRtcPolicy
  )
    return disconnect(
      "VPN disconnected because the WebRTC privacy setting changed.",
    );
  if (!(await chrome.alarms.get(alarm)))
    await chrome.alarms.create(alarm, { periodInMinutes: 0.5 });
  await show("Verifying", "Rechecking the VPN exit.", {
    since: ((await storage.get("vpnView")).vpnView as Result | undefined)
      ?.since,
  });
  return check();
}
async function status(): Promise<Result> {
  const { vpnView, vpnCredential } = (await storage.get([
    "vpnView",
    "vpnCredential",
  ])) as { vpnView?: Result; vpnCredential?: Credential };
  if (!(await chrome.storage.local.get("vpnIntent")).vpnIntent)
    return vpnView?.active
      ? off
      : vpnView || {
          ...off,
          detail: (await chrome.storage.local.get("vpnRecovery"))
            .vpnRecovery as string,
        };
  if (!vpnCredential && vpnView?.state === "Proxy held" && (await owns(true)))
    return vpnView;
  if (!vpnCredential || !(await sameLogin(vpnCredential))) return reconcile();
  if (!(await owns()))
    return show(
      "Proxy conflict",
      "Another extension or browser policy controls routing.",
    );
  if (
    vpnView?.state === "Connected" &&
    (await chrome.privacy.network.webRTCIPHandlingPolicy.get({})).value !==
      webRtcPolicy
  )
    return show("Privacy setting conflict", "Check the browser’s WebRTC policy.");
  if (
    vpnView?.state === "Connected" &&
    (Date.now() - (vpnView.checked || 0) > 45000 ||
      Date.parse(vpnCredential.expires) <= Date.now())
  )
    return show("Reconnecting", "Checking the VPN exit address.", {
      since: vpnView.since,
    });
  return vpnView || { state: "Reconnecting", active: true };
}
let probing = false,
  lastProbe = 0;
async function probe(c: Credential, since: number, initial = false) {
  probing = true;
  try {
    if (initial)
      await show("Verifying", "Checking the VPN exit address.", { since });
    for (let attempt = 0; ; attempt++) {
      try {
        return await verify(c, since, attempt===2);
      } catch (e) {
        if (
          attempt >= 2 ||
          !(await owns()) ||
          !(await sameLogin(c)) ||
          Date.parse(c.expires) <= Date.now() ||
          /WebRTC|exit IP/.test((e as Error).message)
        )
          throw attempt>=2?Error("Could not verify the VPN exit. Check your connection and retry."):e;
        await storage.set({vpnStage:"Retrying exit check · "+(attempt+2)+"/3"});
        await show("Reconnecting", "Retrying the VPN exit check.", {
          since,
        });
        await new Promise((resolve) =>
          setTimeout(resolve, attempt ? 1400 : 400),
        );
      }
    }
  } finally {
    probing = false;
    lastProbe = Date.now();
  }
}
async function check() {
  const { vpnCredential: c, vpnView } = (await storage.get([
    "vpnCredential",
    "vpnView",
  ])) as { vpnCredential?: Credential; vpnView?: Result };
  if (!c) {
    const held = await status();
    if (
      held.state === "Proxy held" &&
      (await chrome.storage.local.get("vpnHandle")).vpnHandle
    )
      return disconnect("Protection held.");
    return held;
  }
  if (!(await sameLogin(c)))
    return disconnect(
      "Account changed. Reconnect with the current account.",
      false,
    );
  try {
    let current = c;
    if (c.requestId || Date.parse(c.expires) - Date.now() < 120000) {
      const i = await getIdentity();
      if (i.account !== c.account || i.device !== c.device)
        throw Error("Account or browser changed. Reconnect to continue.");
      const requestId = c.requestId || crypto.randomUUID();
      await storage.set({ vpnCredential: { ...c, requestId } });
      current = {
        ...c,
        ...(await api("renew", {
          ...i,
          session: c.session,
          secret: c.secret,
          node: c.node,
          requestId,
        })),
        requestId: undefined,
      };
      await storage.set({ vpnCredential: current });
    }
    return await probe(current, vpnView?.since || Date.now());
  } catch (e) {
    if (!(await owns()))
      return show("Proxy conflict", "Check which extension controls the proxy.");
    const pref=await chrome.storage.local.get(["vpnRoute","vpnFailover","vpnAttempt"]);
    if(pref.vpnRoute==="smart"&&pref.vpnFailover&&Date.now()-Number(pref.vpnAttempt||0)>120000&&!(e as any).status&&await sameLogin(c)){
      await chrome.storage.local.set({vpnAttempt:Date.now()});
      try{return await connect("smart",c.node)}catch{/* keep the existing proxy while health checks retry */}
    }
    if (Date.now() > Date.parse(c.expires) + 120000)
      return disconnect(
        "Your VPN credential expired. Reconnect when the gateway is reachable.",
      );
    if ([401, 403].includes((e as { status: number }).status))
      return disconnect(
        /allowance/i.test((e as Error).message)
          ? "Allowance exhausted. Check your monthly data."
          : "Authentication required. Sign in and reconnect.",
      );
    return show(
      Date.parse(c.expires) <= Date.now()
        ? "Session expired"
        : "Connection unverified",
      e instanceof TypeError
        ? "the gateway is temporarily unavailable. Check your network or disconnect."
        : (e as Error).message,
      { since: vpnView?.since },
    );
  }
}
let generation=0;
async function connect(requested?: NodeId|"smart",exclude?:NodeId) {
  const token=generation;
  const stage=async (step:string)=>{
    if(token!==generation)throw Error("Connection cancelled.");
    await storage.set({vpnStage:step});
  };
  await stage("Checking account and servers");
  const s = await settings.get({ incognito: false });
  if (
    ![
      "controllable_by_this_extension",
      "controlled_by_this_extension",
    ].includes(s.levelOfControl)
  )
    throw Error("A browser policy or another extension controls the proxy.");
  const i = await getIdentity();
  const loginBinding = await binding((await readSyncState()).sessionId);
  const pref=await chrome.storage.local.get(["vpnRoute","vpnRouteOwner","vpnRouteInstance"]);
  const choice=requested??(pref.vpnRouteOwner===i.account?pref.vpnRoute as NodeId|"smart":undefined)??"smart";
  let node:NodeId|undefined;
  const registry=await api("status",{});
  if(choice==="smart"){
    const times:Partial<Record<NodeId,number>>={};
    const ids:string[]=registry.locations.map((n:{id:string})=>n.id).filter(nodeId);
    const all=await storage.get(ids.map(k=>"vpnTime:"+k));
    for(const k of ids){
      const t=all["vpnTime:"+k] as {at:number;latency:number;instance?:string}|undefined;
      if(t&&t.instance===registry.locations.find((n:{id:string})=>n.id===k)?.instance&&Date.now()-t.at<300000)times[k]=t.latency
    }
    const key="autoRoute:"+i.account;
    const preference=(await chrome.storage.local.get(key))[key] as {mode:string;anchor:string}|undefined;
    node=recommended(registry,times,exclude,preference?.mode,preference?.anchor)
    if(!node)throw Error("Auto found no eligible location. Select a location manually to use a data pack on a premium server.")
  }else node=choice;
  if(!nodeId(node))throw Error("Invalid server selection.");
  const found=registry.locations.find((n:{id:string})=>n.id===node);
  if(!found||(!requested&&choice!=="smart"&&pref.vpnRouteInstance&&pref.vpnRouteInstance!==found.instance))throw Error("Location removed or replaced. Select a server again.");
  await stage("Opening authenticated session");
  const c: Credential = {
    ...(await api("connect", { device: i.device, proof: i.proof, node,instance:found.instance })),
    node,
    loginBinding,
    account: i.account,
    device: i.device,
  };
  try {
    if (!(await sameLogin(c)))
      throw Error("Account changed. Reconnect to continue.");
    await chrome.storage.local.remove("vpnRecovery");

    await storage.set({ vpnCredential: c });
    await chrome.storage.local.set({
      vpnIntent: true,
      vpnHandle: { device: c.device, session: c.session, account: c.account },
    });
    await stage("Applying proxy settings");
    await show("Connecting");
    await chrome.privacy.network.webRTCIPHandlingPolicy.set({
      scope: "regular",
      value: webRtcPolicy,
    });
    await applyProxy(await listFor(c.account), node);
    await chrome.storage.local.set({ vpnRoute:choice,vpnRouteInstance:found.instance??null,vpnRouteOwner:i.account });
    await chrome.alarms.create(alarm, { periodInMinutes: 0.5 });
    await stage("Verifying exit IP");
    const connected=await probe(c,Date.now(),true);
    if(token!==generation)return disconnect("Connection cancelled.");
    const key="recentRoutes:"+c.account;
    const prior=(await chrome.storage.local.get(key))[key] as string[]||[];
    await chrome.storage.local.set({[key]:[node,...prior.filter(id=>id!==node)].slice(0,4)});
    return connected;
  } catch (e) {
    return disconnect("Connection failed. " + (e as Error).message, true, true);
  }
}
let discovery:Promise<void>|undefined;
export function discover(){
 if(!discovery)discovery=(async()=>{
  const sync=await readSyncState();
  if(!sync.sessionId)return storage.remove("vpnLocations");
  const {locations}=await api("status",{});
  if((await readSyncState()).sessionId===sync.sessionId)await storage.set({vpnLocations:{at:Date.now(),owner:sync.account?.account_id,locations}});
 })().catch(()=>{}).finally(()=>{discovery=undefined});
 return discovery;
}
export function vpnCommand(action: string, minutes?:number) {
  if(action==="disconnect"||action==="cancel")generation++;
  return one(async () => {
    if(["disconnect","cancel","connect","pause","startup","boot","resume","scheduled","restore"].includes(action)){
      const local=chrome.storage.local;
      const {vpnPause,vpnHoldOnLoss}=await local.get(["vpnPause","vpnHoldOnLoss"]);
      const pause=vpnPause as {owner:string;until:number}|undefined;
      if(action==="pause"){
        if(vpnHoldOnLoss)throw Error("Kill switch is enabled. Pause is unavailable while it protects your connection.");
        const owner=(await readSyncState()).account?.account_id;
        if(!owner||!Number.isInteger(minutes)||minutes!<0||minutes!>525600)throw Error("Invalid pause.");
        if(pause?.owner!==owner){
          if((await status()).state!=="Connected")throw Error("Connect before pausing.");
          const stopped=await disconnect();
          if(stopped.active)throw Error("Could not release the proxy.");
        }
        const until=minutes?Date.now()+minutes*60000:-1;
        await local.set({vpnPause:{owner,until}});
        if(until>0)await chrome.alarms.create("vpn-resume",{when:until});else await chrome.alarms.clear("vpn-resume");
        return off;
      }
      if(action==="cancel"||action==="disconnect"||action==="connect"){
        await local.remove("vpnPause");await chrome.alarms.clear("vpn-resume");
        if(action==="cancel")return disconnect("Connection cancelled.");
      }else if(pause){
        if(pause.owner!==(await readSyncState()).account?.account_id){await local.remove("vpnPause");await chrome.alarms.clear("vpn-resume");return off;}
        if(pause.until<0||pause.until>Date.now()){
          if(pause.until>0)await chrome.alarms.create("vpn-resume",{when:pause.until});
          return off;
        }
        await local.remove("vpnPause");
        try{return await connect()}catch(e){return show("Disconnected","Resume failed. "+(e as Error).message)}
      }else if(action==="resume")return off;
    }
    if (action === "disconnect") {
      await chrome.storage.local.remove("scheduleOwns");
      return disconnect();
    }
    if (action === "scheduled" || action === "boot")
      return automate(action === "boot");
    if (nodeId(action) || action==="smart") {
      const prior = await status();
      if (!prior.active) {
        const route=action==="smart"?null:(await api("status",{})).locations.find((n:{id:string})=>n.id===action);
        if(action!=="smart"&&!route?.available)throw Error("Location unavailable. Choose another server.");
        await chrome.storage.local.set({ vpnRouteInstance:route?.instance??null,vpnRoute:action,vpnRouteOwner:(await readSyncState()).account?.account_id });
        return { ...prior, node:action==="smart"?undefined:action };
      }
      if (prior.node === action && prior.state === "Connected"){
        const route=(await api("status",{})).locations.find((n:{id:string})=>n.id===action);
        await chrome.storage.local.set({vpnRoute:action,vpnRouteInstance:route?.instance??null,vpnRouteOwner:(await readSyncState()).account?.account_id});
        return prior;
      }
      await show("Connecting", "Switching locations…");
      try {
        return await connect(action);
      } catch (e) {
        await check();
        throw e;
      }
    }
    if (action === "connect") {
      const s = await status();
      if (s.state === "Connected") return s;
      return connect();
    }
    if (action === "check") return check();
    if (action === "restore") return reconcile();
    if (action === "startup") return reconcile();
    return status();
  });
}
async function automate(boot: boolean) {
  const sync = await readSyncState(),
    owner = sync.account?.account_id;
  if (!owner || !sync.sessionId) return off;
  const key = "flight:" + owner;
  const data = await chrome.storage.local.get([
    key,
    "scheduleOwns",
    "flightWindow",
    "vpnIntent",
  ]);
  const p = data[key] as
    | {
        auto: boolean;
        enabled: boolean;
        days: number[];
        start: string;
        end: string;
      }
    | undefined;
  if (!p) return off;
  const now = new Date(),
    hm =
      String(now.getHours()).padStart(2, "0") +
      ":" +
      String(now.getMinutes()).padStart(2, "0");
  const start = new Date(now);
  if (p.start > p.end && hm < p.end) start.setDate(start.getDate() - 1);
  const active =
    p.enabled &&
    p.days.includes(start.getDay()) &&
    (p.start < p.end
      ? hm >= p.start && hm < p.end
      : p.start > p.end && (hm >= p.start || hm < p.end));
  const windowId = active ? owner + " " + start.toDateString() + p.start : "";
  if (p.enabled && !active) {
    await chrome.storage.local.remove("flightWindow");
    if (data.scheduleOwns === owner) {
      await chrome.storage.local.remove("scheduleOwns");
      return disconnect();
    }
    return off;
  }
  if (p.enabled ? data.flightWindow === windowId && !boot : !boot || !p.auto)
    return off;
  if (active) await chrome.storage.local.set({ flightWindow: windowId });
  if (data.vpnIntent && (await storage.get("vpnCredential")).vpnCredential)
    return status();
  try {
    const result = await connect();
    if (active && result.state === "Connected")
      await chrome.storage.local.set({ scheduleOwns: owner });
    return result;
  } catch {
    await chrome.storage.local.set({
      vpnRecovery:
        "Automatic connection failed. Check registration, consent and available data.",
    });
    return status();
  }
}
const attempts = new Map<string, number>();
chrome.webRequest.onAuthRequired.addListener(
  (d, done) => {
    if (!done) return undefined;
    if (
      !d.isProxy ||
      !supported(d.challenger.host.toLowerCase()) ||
      d.challenger.port !== 443 ||
      d.realm?.replace(/([A-Z]{2})-(\d+)$/, "$1$2")!=="Shuttle "+d.challenger.host.split(".")[0].toUpperCase() ||
      d.scheme.toLowerCase() !== "basic"
    ) {
      done({});
      return undefined;
    }
    void (async () => {
      const n = attempts.get(d.requestId) || 0;
      if (n >= 2 || !(await owns())) {
        done({ cancel: true });
        return;
      }
      const { vpnCredential: c } = (await storage.get("vpnCredential")) as {
        vpnCredential?: Credential;
      };
      if (
        !c ||
        gatewayHost(c.node) !== d.challenger.host.toLowerCase() ||
        !(await owns(false, c.node)) ||
        Date.parse(c.expires) <= Date.now() ||
        !(await sameLogin(c))
      ) {
        done({ cancel: true });
        return;
      }
      attempts.set(d.requestId, n + 1);
      done({ authCredentials: { username: c.session, password: c.secret } });
    })().catch(() => done({ cancel: true }));
    return undefined;
  },
  { urls: ["<all_urls>"] },
  ["asyncBlocking"],
);
for (const event of [
  chrome.webRequest.onCompleted,
  chrome.webRequest.onErrorOccurred,
])
  event.addListener(
    (d) => {
      attempts.delete(d.requestId);
    },
    { urls: ["<all_urls>"] },
  );
chrome.alarms.onAlarm.addListener((a) => {
  if(a.name==="vpn-resume")void vpnCommand("resume").catch(()=>{});
  if (a.name === "shuttle-schedule")
    void vpnCommand("scheduled").catch(() => {});
  if (a.name === alarm) void vpnCommand("check");
});
let pending = false;
onProxyError.addListener((error) => {
  // Chrome reports individual rejected tunnels too. One independent check per burst.
  if (probing || pending || (!error?.fatal && Date.now() - lastProbe < 3000))
    return;
  pending = true;
  void one(async () => {
    const { vpnCredential, vpnView } = (await storage.get([
      "vpnCredential",
      "vpnView",
    ])) as { vpnCredential?: Credential; vpnView?: Result };
    if (
      !vpnCredential ||
      (vpnView?.state === "Connection unverified" &&
        Date.now() - lastProbe < 15000) ||
      !(await owns()) ||
      !(await chrome.storage.local.get("vpnIntent")).vpnIntent
    )
      return;
    await show("Reconnecting", "Checking the gateway after a network error.", {
      since: vpnView?.since,
    });
    await check();
  })
    .catch(() => {})
    .finally(() => {
      pending = false;
    });
});
settings.onChange.addListener(() => {
  void one(async () => {
    if (
      (await chrome.storage.local.get("vpnIntent")).vpnIntent &&
      !(await owns(true))
    )
      return reconcile();
    return status();
  }).catch(() => {});
});
chrome.webRequest.onErrorOccurred.addListener(
  (details) => {
    if (
      details.tabId < 0 ||
      !tunnelRefused(details.error)
    )
      return;
    void (async () => {
      const { vpnCredential: c } = (await storage.get("vpnCredential")) as {
        vpnCredential?: Credential;
      };
      if (!c || !(await owns())) return;
      const host = new URL(details.url).hostname
        .toLowerCase()
        .replace(/^\[|\]$/g, "")
        .replace(/\.$/, "");
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(c.session + "\0" + host),
      );
      const hash = [...new Uint8Array(bytes)]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      const { reason } = await api("warning", { session: c.session, hash });
      if (!["network", "threat", "policy", "test"].includes(reason)) return;
      securityEvent("VPN block · " + reason);
      // Firefox names the failed address only once its own error page is there.
      for (let tries = 0; tries < 20; tries++) {
        const tab = await chrome.tabs.get(details.tabId);
        if ((tab.pendingUrl || tab.url) === details.url) {
          await chrome.tabs.update(details.tabId, {
            url:
              chrome.runtime.getURL("vpn-warning.html") +
              "#" +
              new URLSearchParams({ reason, host }),
          });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    })().catch(() => {});
  },
  { urls: ["https://*/*"], types: ["main_frame"] },
);
