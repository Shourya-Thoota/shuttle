import { browserName, firefox } from "./target";
import {Quality,useGlass,useTone} from "./Glass";
import {PauseDialog,Remaining} from "./Duration";
import {Notice} from "./Notice";
import { Setting, Switch } from "./ui";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_SYNC_SERVER, type SyncState } from "./sync";
import { Icon, VibhavLogo } from "./icons";
import {
  VPN_REPORT_REASONS,
  VpnApiError,
  consentPayload,
  disconnectPayload,
  formatVpnBytes,
  formatVpnSpeed,
  isValidReportDomain,
  mapVpnPresentation,
  planDisplayName,
  preferPayload,
  registerPayload,
  removePayload,
  renamePayload,
  reportPayload,
  vpnApiRequest,
  type BrowserVpnState,
  type OrbitState,
  type VpnDeviceIdentity,
  type VpnReportReason,
  type VpnStatus,
} from "./vpnClient";

const DOCS_URL = "https://shuttle.vibhav.app/policies.html";
const SUPPORT_EMAIL = "support@vibhav.app";

const REPORT_REASON_LABELS: Record<VpnReportReason, string> = {
  threat: "Threat list block (false positive)",
  policy: "Network policy",
  network: "Restricted network / infrastructure block",
  unknown: "Other or unknown block",
};

const SECURITY_ALERT_LABELS: Record<string, string> = {
  "credential-reuse": "Concurrent credential use detected",
  "registration-rate": "High device registration rate",
  "replacement-rate": "30-day device replacement limit reached",
  "session-rate": "High connection attempt rate",
  "identity-mismatch": "Installation identity mismatch",
  "verification-required": "Fresh Vibhav sign-in required",
};

import {readSyncState} from "./sync";
type NodeId = string;
const countryFlag=(c:string)=>Array.from(c,ch=>String.fromCodePoint(127397+ch.charCodeAt(0))).join("");
function Location({selected="smart",status,local,pick,busy,reload,owner}:{owner?:string;selected?:NodeId;status?:VpnStatus|null;local?:BrowserVpnState;pick?:(n:NodeId)=>void;busy?:boolean;reload?:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),[filter,search]=useState(""),[country,setCountry]=useState("");
 const rows=status?.locations||[],names=new Intl.DisplayNames(["en"],{type:"region"});
 const results=rows.filter(n=>[n.city,n.name,n.region,names.of(n.country||"ZZ")].join(" ").toLowerCase().includes(filter.trim().toLowerCase()));
 const codes=Array.from(new Set(results.map(n=>n.country||"ZZ"))).sort((a,b)=>String(names.of(a)).localeCompare(String(names.of(b))));
 const current=rows.find(n=>n.id===selected), live=local?.state==="Connected"?local.node:undefined;
 const autoKey="autoRoute:"+owner;
 const [auto,setAuto]=useState({mode:"Balanced",anchor:""});
 const prefer=(mode:string,anchor="")=>{setAuto({mode,anchor});void chrome.storage.local.set({[autoKey]:{mode,anchor}})};
 useEffect(()=>{if(owner)void chrome.storage.local.get(autoKey).then(d=>setAuto(d[autoKey] as typeof auto||{mode:"Balanced",anchor:""}))},[owner]);
 const favKey="routeStars:"+owner,recentKey="recentRoutes:"+owner;
 const [stars,fav]=useState<string[]>([]),[recent,remember]=useState<string[]>([]);
 useEffect(()=>{if(owner)void chrome.storage.local.get([favKey,recentKey]).then(r=>{fav((r[favKey] as string[])||[]);remember((r[recentKey] as string[])||[])})},[owner,live]);
 const target=rows.find(n=>n.id===(live||selected));
 const star=(id:string)=><button className="starRoute" type="button" aria-label={(stars.includes(id)?"Remove favorite ":"Favorite ")+id} aria-pressed={stars.includes(id)} onClick={()=>{
 const updated=stars.includes(id)?stars.filter(v=>v!==id):[...stars,id];fav(updated);void chrome.storage.local.set({[favKey]:updated})
 }}>{stars.includes(id)?"★":"☆"}</button>;
 const choose=(id:string)=>{dialog.current?.close();pick?.(id)};
 function open(code:string){setCountry(code);search("");dialog.current?.scrollTo(0,0)}
 return <div className="vpnPlace">
 <button type="button" onClick={()=>{open("");dialog.current?.showModal();reload?.()}} aria-haspopup="dialog"><Quality node={live||target?.id} ms={live?local?.latency:target?.latency}/><span className="placeName">{selected==="smart"?"Auto"+(live?" · "+(local?.city||rows.find(n=>n.id===live)?.city||"VPN"):""):current?countryFlag(current.country||"ZZ")+" "+(current.name||current.city):"Choose location"}</span><span className="placeChange">{owner?"Change":"⌄"}</span></button>
 {owner&&target&&star(target.instance||target.id)}
 <dialog ref={dialog} className="routePicker" aria-label="VPN locations">
 <header>{country&&<button aria-label="Back to countries" onClick={()=>open("")}>‹</button>}<strong>{country?countryFlag(country)+" "+names.of(country):"VPN locations"}</strong><button type="button" onClick={()=>dialog.current?.close()} aria-label="Close locations">×</button></header>
 {!country&&<button className="routeRow fastest" disabled={busy||!pick} aria-pressed={selected==="smart"} onClick={()=>choose("smart")}><Icon name="vpn" size={23}/><span>Auto<small>{auto.mode} · eligible servers</small></span><b>{selected==="smart"?"✓":""}</b></button>}
 {!country&&owner&&<details className="autoPrefs"><summary>Auto preferences</summary>
 <p>Fastest uses recent latency estimates. Closest uses a reference city you choose. Balanced weighs latency and capacity.</p>
 <div className="choiceTiles">{["Balanced","Fastest","Capacity","Closest"].map(mode=><button key={mode} aria-pressed={auto.mode===mode} onClick={()=>prefer(mode,auto.anchor)}>{mode}</button>)}</div>
 {auto.mode==="Closest"&&<><p>Choose a city or use Balanced until you select one.</p>{rows.filter(n=>n.instance&&n.lat!=null).map(n=><button key={n.id} className="routeRow" aria-pressed={auto.anchor===n.instance} onClick={()=>prefer("Closest",n.instance)}>{n.city}{auto.anchor===n.instance?" ✓":""}</button>)}</>}
 </details>}
 <input type="search" aria-label="Search locations" placeholder={country?"Search servers":"Country, state or city"} value={filter} onChange={e=>search(e.target.value)}/>
 {!country&&status?.usage.plan==="free"&&<p>Auto uses included locations. You can choose a premium server to spend purchased data.</p>}
 {!status&&<p>Sign in to view available locations.</p>}
 {status&&(!codes.length||country&&!codes.includes(country))&&<p>No matching locations.</p>}
 {!country&&owner&&[stars,recent].map((ids,i)=>{
 const listed=ids.flatMap(id=>results.filter(n=>i?n.id===id:(n.instance||n.id)===id));
 return listed.length?<section className="pinnedRoutes" key={i}><strong>{i?"Recently used":"Favorites"}</strong>
 {!!i&&<button onClick={()=>{remember([]);void chrome.storage.local.remove(recentKey)}}>Clear</button>}
 {listed.map(n=><button key={n.id} disabled={!n.available||busy} onClick={()=>choose(n.id)}>{countryFlag(n.country||"ZZ")} {n.city}{n.available?"":" · Unavailable"}</button>)}</section>:null
 })}
 {!country?codes.map(code=>{
 const group=results.filter(n=>(n.country||"ZZ")===code);
 return <button key={code} className="routeRow" onClick={()=>open(code)}><span>{countryFlag(code)}　{names.of(code)}</span><small>{group.some(n=>n.id===live)?"Connected · ":""}{group.filter(n=>n.available).length} available　›</small></button>
 }):results.filter(n=>(n.country||"ZZ")===country).map(n=>{
 const state=n.id===live?"Connected":n.maintenance?"Maintenance":n.restricted?"Restricted":n.locked?"Locked":n.full||n.exhausted?"At capacity":n.available?"Online":"Offline";
 return <div key={n.id} className="routeWithStar"><button className="routeRow serverChoice" disabled={busy||!n.available||!pick} aria-pressed={n.id===selected} onClick={()=>choose(n.id)}>
 <span>{n.name||n.city}<small>{n.city!==n.name?n.city+" · ":""}{n.region} · {n.packOnly?"Purchased data":n.premium?"Premium":"Included"}</small>
 {n.serviceStart&&<small className="leaving">Maintenance · {new Date(n.serviceStart).toLocaleString()} – {new Date(n.serviceEnd!).toLocaleString()} {n.serviceNote}</small>}
 {n.retireAt&&<small className="leaving">Scheduled retirement · {new Date(n.retireAt).toLocaleString()} {n.explanation} {n.replacement&&"Recommended · "+n.replacement}</small>}</span>
 <small>{n.locked&&<Icon name="lock" size={14}/>} {state} {n.available&&n.latency!=null?n.latency+" ms":""} {n.id===selected?"✓":""}</small></button>{owner&&star(n.instance||n.id)}</div>})}
 </dialog></div>
}
function Elapsed({since}:{since:number}){
 const [now,tick]=useState(Date.now);
 useEffect(()=>{const id=setInterval(()=>tick(Date.now()),1000);return()=>clearInterval(id)},[]);
 const n=Math.max(0,Math.floor((now-since)/1000));
 return <>{[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,"0")).join(":")}</>
}
/** Firefox keeps private windows out of the VPN until the user lets Shuttle run there. */
function PrivateNote(){
 const [out,set]=useState(false);
 useEffect(()=>{if(firefox)void chrome.extension.isAllowedIncognitoAccess().then(ok=>set(!ok))},[]);
 return out?<p className="mutedCopy"><small>Private windows do not use the VPN yet. To include them, open Add-ons and themes, choose Shuttle and allow “Run in Private Windows”.</small></p>:null
}
function GeoQuick(){
 const [on,set]=useState(false);
 useEffect(()=>{chrome.storage.local.get("vpnGeoEnabled").then(d=>set(!!d.vpnGeoEnabled))},[]);
 return <div className="quickGeo"><span>Geo Spoof</span><button type="button" className="switch" role="switch" aria-label="Geo Spoof" aria-checked={on} onClick={async()=>{await chrome.storage.local.set({vpnGeoEnabled:!on});set(!on)}}><i/></button></div>
}

function OrbitVisual({ state }: { state: OrbitState }) {
  return (
    <div className={"vpnOrbit state-" + state} aria-hidden="true">
      <svg viewBox="0 0 144 144" className="vpnOrbitSvg">
        <defs>
          <radialGradient id="lens" cx=".32" cy=".16" r=".84">
            <stop stopColor="white" stopOpacity=".58"/><stop offset=".48" stopColor="var(--orbit-craft,#90dbff)" stopOpacity=".24"/><stop offset=".86" stopColor="#061c3a" stopOpacity=".68"/><stop offset="1" stopColor="var(--orbit-craft,#90dbff)" stopOpacity=".7"/>
          </radialGradient>
          <linearGradient id="rim" x2=".35" y2="1"><stop stopColor="white"/><stop offset=".37" stopColor="var(--orbit-craft,#90dbff)" stopOpacity=".25"/><stop offset=".7" stopColor="#072044"/><stop offset="1" stopColor="var(--orbit-craft,#90dbff)"/></linearGradient>
        </defs>
        <circle cx="72" cy="72" r="61" fill="#061931" stroke="url(#rim)" strokeWidth="2"/>
        <circle cx="72" cy="72" r="53" stroke="var(--orbit-craft,#90dbff)" strokeOpacity=".5" fill="none"/>
        <ellipse cx="72" cy="72" rx="69" ry="29" transform="rotate(-32 72 72)" stroke="url(#rim)" fill="none"/>
        <circle cx="72" cy="72" r="43" fill="url(#lens)" stroke="url(#rim)" strokeWidth="3"/>
        <path d="M39 57 Q63 20 100 48 Q66 39 39 57" fill="white" opacity=".32"/>
        <g className="orbitTrack">
          <path
            d="M 38 31 A 53 53 0 0 1 70 19"
            className="orbitTail"
            stroke="url(#rim)"
          />
          <g
            className="orbitSpacecraft"
            transform="translate(72, 19) scale(1.42)"
          >
            <path className="orbitPlume" d="M -11 0 L -5 -2.2 L -5 2.2 Z" />
            <path
              className="orbitHull"
              d="M 8 0 L 1.5 -3.6 L -5.5 -6.2 L -3.5 -1.8 L -6 -1.8 L -6 1.8 L -3.5 1.8 L -5.5 6.2 L 1.5 3.6 Z"
            />
            <circle cx="2" cy="0" r="1.25" className="orbitCockpit" />
          </g>
        </g>
        
      </svg>
      <svg
        className="orbitMark"
        viewBox="0 0 24 24"
        width="24"
        height="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <path d="M12 3v9M7 6a8 8 0 1 0 10 0" />
      </svg>
    </div>
  );
}

function BypassList({ owner }: { owner: string }) {
  const [paused, pause] = useState<string[]>([]),
    [query, search] = useState(""),
    [editing, edit] = useState("");
  const [list, set] = useState<string[]>([]),
    [entry, input] = useState(""),
    [error, notify] = useState(""),
    [pending, wait] = useState(false);
  useEffect(() => {
    const key = "vpnDirect:" + owner;
    void chrome.storage.local.get([key, "vpnPaused:" + owner]).then((d) => {
      set(Array.isArray(d[key]) ? d[key] : []);
      pause((d["vpnPaused:" + owner] || []) as string[]);
    });
  }, [owner]);
  async function save(value: string, remove = false, change = "") {
    wait(true);
    notify("");
    try {
      const result = await chrome.runtime.sendMessage({
        kind: "vpn-bypass",
        owner,
        entry: value,
        change,
        previous: change === "edit" ? editing : "",
        remove,
      });
      if (!Array.isArray(result?.list))
        throw Error(result?.error || "Could not update VPN settings.");
      set(result.list);
      pause(result.disabled || []);
      edit("");
      if (!remove) input("");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="vpnSubCard">
      <h4>VPN bypass list</h4>
      <p className="vpnMutedText">
        These exact hosts use your regular IP and skip VPN protection on this
        browser. Subdomains stay on the VPN unless listed. Reload open tabs
        after changes.
      </p>
      <form
        className="vpnReportForm"
        onSubmit={(e) => {
          e.preventDefault();
          void save(entry, false, editing ? "edit" : "");
        }}
      >
        <div className="vpnDirectRow">
          <input
            aria-label="Hostname to bypass"
            value={entry}
            onChange={(e) => input(e.target.value)}
            maxLength={253}
            placeholder="news.example.com"
            autoComplete="off"
          />
          <button
            type="submit"
            className="vpnSecondaryBtn"
            disabled={pending || !entry.trim()}
          >
            {editing ? "Save site" : "Add site"}
          </button>
        </div>
      </form>
      {error && (
        <Notice warning title="Check settings" message={error}/>
      )}
      {!!(list.length + paused.length) && (
        <div className="vpnDirectRow">
          <input
            type="search"
            placeholder="Search sites"
            aria-label="Search bypass list"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <button
            className="vpnInlineLink"
            disabled={pending}
            onClick={() =>
              confirm("Clear all VPN bypass entries?") &&
              save("", true, "clear")
            }
          >
            Clear all
          </button>
        </div>
      )}
      {[...list, ...paused]
        .filter((n) => n.includes(query.trim().toLowerCase()))
        .map((name) => (
          <div className="vpnDirectRow" key={name}>
            <span>{name}</span>
            <button
              className="vpnInlineLink"
              disabled={pending}
              onClick={() => {
                edit(name);
                input(name);
              }}
            >
              Edit
            </button>
            <button
              className="vpnInlineLink"
              disabled={pending}
              onClick={() =>
                save(name, false, paused.includes(name) ? "enable" : "pause")
              }
            >
              {paused.includes(name) ? "Enable bypass" : "Pause bypass"}
            </button>
            <button
              type="button"
              className="vpnInlineLink"
              disabled={pending}
              aria-label={"Remove " + name + " from bypass list"}
              onClick={() => save(name, true)}
            >
              Remove
            </button>
          </div>
        ))}
    </section>
  );
}
const DEFAULT_LOCAL: BrowserVpnState = { state: "Disconnected", active: false };

export function VpnPanel({
  sync,
  openAccount,
  manage,
  compact = false,
  popupMode = false,
  onDismiss,
}: {
  sync: SyncState;
  openAccount: () => void;
  manage?: () => void;
  compact?: boolean;
  popupMode?: boolean;
  onDismiss?: () => void;
}) {
  const [status, setStatus] = useState<VpnStatus | null>(null);
  const [local, setLocal] = useState<BrowserVpnState>(DEFAULT_LOCAL);
  useEffect(() => {
    const change = (
      values: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area === "session"&&values.vpnLocations?.newValue){
        const snapshot=values.vpnLocations.newValue as {owner:string;locations:VpnStatus["locations"]};
        if(snapshot.owner===sync.account?.account_id)setStatus(s=>s?{...s,locations:snapshot.locations}:null);
      }
      if (area === "session" && values.vpnView?.newValue)
        setLocal(values.vpnView.newValue as BrowserVpnState);
    };
    chrome.storage.onChanged.addListener(change);
    return () => chrome.storage.onChanged.removeListener(change);
  }, [sync.account?.account_id]);
  const [choice, select] = useState<NodeId>("smart");
  useEffect(() => {
    void chrome.storage.local
      .get(["vpnRoute","vpnRouteOwner"])
      .then(async(d) => {if(d.vpnRouteOwner===(await readSyncState()).account?.account_id)select((d.vpnRoute as NodeId)||"smart")});
  }, []);
  const selected = local.active && local.node ? local.node : choice,
    city = status?.locations?.find(n=>n.id===selected)?.city||(selected==="smart"?"Auto":"Choose location");
  const [identity, setIdentity] = useState<VpnDeviceIdentity | null>(null);
  const [loading, setLoading] = useState(false);
  const primaryPending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const verifyDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = verifyDialog.current;
    if (status?.verificationRequired && dialog && !dialog.open)
      dialog.showModal();
    if (!status?.verificationRequired) dialog?.close();
  }, [status?.verificationRequired]);
  async function verify() {
    try {
      const result = await chrome.runtime.sendMessage({
        kind: "vibhav-login-start",
        verify: true,
      });
      if (!result?.sync)
        throw Error(result?.error || "Could not open Vibhav.");
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  const [sessionExpired, setSessionExpired] = useState(false);
  const [note, setNote] = useState("");
  const [until,paused]=useState(0),[duration,ask]=useState(false),[stage,progress]=useState("Preparing connection"),[ordinary,ip]=useState("—"),[attempt,attempting]=useState(false);
  const moving=attempt||["Connecting","Verifying","Reconnecting"].includes(local.state);
  useEffect(()=>{
    const read=()=>void chrome.storage.local.get("vpnPause").then(d=>{
      const p=d.vpnPause as {owner:string;until:number}|undefined;
      paused(p&&p.owner===sync.account?.account_id?p.until:0)
    });
    read();
    const change=(d:Record<string,chrome.storage.StorageChange>,area:string)=>{
      if(area==="local"&&d.vpnPause)read();
      if(area==="session"&&d.vpnStage)progress(String(d.vpnStage.newValue))
    };
    chrome.storage.onChanged.addListener(change);return()=>chrome.storage.onChanged.removeListener(change)
  },[sync.account?.account_id]);
  useEffect(()=>{
   if(!sync.sessionId||local.state!=="Disconnected"||moving)return;
   let alive=true;
   const verify=()=>{ip("—");void fetch("https://api.ipify.org/?format=json",{credentials:"omit",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(4500)})
   .then(r=>r.json()).then(d=>{if(alive&&/^[0-9a-f:.]{3,45}$/i.test(d.ip))ip(d.ip)}).catch(()=>{})};
   verify();window.addEventListener("online",verify);
   return()=>{alive=false;window.removeEventListener("online",verify)}
  },[local.state,moving,sync.sessionId]);
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [label, setLabel] = useState(browserName + " browser");
  const [renameId, setRenameId] = useState("");
  const [renameVal, setRenameVal] = useState("");
  const [failover,setFailover]=useState(false);
  const [hold, setHold] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportDomain, setReportDomain] = useState("");
  const [reportReason, setReportReason] = useState<VpnReportReason>("threat");
  const [reportDetails, setReportDetails] = useState("");
  const [reportConsent, setReportConsent] = useState(false);
  const [reportReceipt, setReportReceipt] = useState("");

  const sampleReceived = useRef(0);
  const activeAbort = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeAbort.current?.abort();
    };
  }, []);

  const callApi = useCallback(
    async <T,>(
      path: string,
      body?: Record<string, unknown>,
      signal?: AbortSignal,
    ): Promise<T> => {
      return vpnApiRequest<T>(path, {
        sessionId: sync.sessionId,
        serverUrl: sync.serverUrl,
        expectedServer: DEFAULT_SYNC_SERVER,
        body,
        signal,
        timeoutMs: 8000,
      });
    },
    [sync.sessionId, sync.serverUrl],
  );

  const readLocalStatus = useCallback(async () => {
    try {
      const res = (await chrome.runtime.sendMessage({
        kind: "vpn-command",
        action: "status",
      })) as BrowserVpnState | undefined;
      if (mounted.current && res && typeof res.state === "string") {
        setLocal(res);
      }
    } catch {
      // Ignore transient popup-close message errors.
    }
  }, []);

  const refresh = useCallback(
    async (silent = false) => {
      if (!sync.sessionId) return;
      if (silent && activeAbort.current && !activeAbort.current.signal.aborted) return;
      activeAbort.current?.abort();
      const controller = new AbortController();
      activeAbort.current = controller;
      if (!silent) setLoading(true);
      try {
        const [idRes, locRes, srvRes] = await Promise.all([
          chrome.runtime
            .sendMessage({ kind: "vpn-device-identity" })
            .catch(() => null) as Promise<
            (VpnDeviceIdentity & { error?: string }) | null
          >,
          chrome.runtime
            .sendMessage({ kind: "vpn-command", action: "status" })
            .catch(() => null) as Promise<BrowserVpnState | null>,
          callApi<VpnStatus>("status", undefined, controller.signal),
        ]);
        if (!mounted.current || controller.signal.aborted) return;
        if (
          idRes &&
          typeof idRes.id === "string" &&
          typeof idRes.proof === "string"
        ) {
          setIdentity({ id: idRes.id, proof: idRes.proof });
        }
        if (locRes && typeof locRes.state === "string") {
          setLocal(locRes);
        }
        sampleReceived.current = performance.now();
        setStatus(srvRes);
        setSessionExpired(false);
        setErr("");
      } catch (e) {
        if (!mounted.current || (e as Error).name === "AbortError") return;
        setStatus(null);
        if (e instanceof VpnApiError && e.status === 401) {
          setSessionExpired(true);
          setStatus(null);
          setErr(
            "Your Vibhav session expired. Sign in again to use Shuttle VPN.",
          );
        } else {
          setErr((e as Error).message || "Could not load VPN status.");
        }
      } finally {
        if (activeAbort.current === controller) { activeAbort.current = null; if (mounted.current) setLoading(false); }
      }
    },
    [callApi, sync.sessionId],
  );

  useEffect(() => {
    void chrome.storage.local.get("vpnFailover").then(d=>setFailover(!!d.vpnFailover));
    void chrome.storage.local.get("vpnHoldOnLoss").then((d) => {
      if (mounted.current) setHold(Boolean(d.vpnHoldOnLoss));
    });
  }, []);

  // Reset per-account UI state when session or account changes.
  useEffect(() => {
    setStatus(null);
    setIdentity(null);
    setErr("");
    setNote("");
    setSessionExpired(false);
    setChecks({});
    setReportReceipt("");
    if (!sync.sessionId) {
      setLocal(DEFAULT_LOCAL);
      return;
    }
    void refresh(false);

    const localTimer = setInterval(() => {
      if (document.visibilityState === "visible") void readLocalStatus();
    }, 3000);
    const serverTimer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh(true);
    }, local.state==="Connected"?5500:30000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refresh(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(localTimer);
      clearInterval(serverTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      activeAbort.current?.abort();
    };
  }, [sync.sessionId, sync.account?.account_id, refresh, readLocalStatus,local.state==="Connected"]);

  async function runAction(fn: () => Promise<void>) {
    setBusy(true);
    setErr("");
    setNote("");
    try {
      await fn();
      await refresh(true);
    } catch (e) {
      if (e instanceof VpnApiError && e.status === 401) {
        setSessionExpired(true);
        setStatus(null);
        setErr("Your Vibhav session expired. Sign in again to continue.");
      } else {
        setErr((e as Error).message || "Action failed.");
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const toggleHold = async () => {
    const next = !hold;
    setHold(next);
    await chrome.storage.local.set({ vpnHoldOnLoss: next });
  };

  const glass=useGlass();useTone(local.state,glass.tones);
  const planned=status?.locations?.find(n=>n.id===selected&&n.serviceStart);
  useEffect(()=>{
    if(!planned)return;
    const key="maintenance:"+planned.instance+":"+planned.serviceStart;
    if(!sessionStorage.getItem(key)){
      sessionStorage.setItem(key,"shown");
      setNote(planned.city+" maintenance · "+new Date(planned.serviceStart!).toLocaleString()+" – "+new Date(planned.serviceEnd!).toLocaleString());
    }
  },[planned?.instance,planned?.serviceStart]);
  // Signed-out view
  if (!sync.sessionId) {
    return (
      <section
        className={
          "vpnSurface signedOut" + (popupMode ? " popupVpn" : " dashVpn")
        }
        aria-label="Shuttle VPN"
      >
        <div className="vpnHead">
          <div className="vpnTitleGroup">
            <span className="vpnEyebrow">Shuttle VPN</span>
            <span className="vpnStatusPill muted">Disconnected</span>
          </div>
          {popupMode && onDismiss && (
            <button
              type="button"
              className="vpnDismissBtn"
              aria-label="Hide VPN panel"
              title="Hide VPN panel"
              onClick={onDismiss}
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </div>

        <div className="vpnOrbitWrap">
          <OrbitVisual state="signed-out" />
          <Location />
        </div>

        <div className="vpnSignedOutCopy">
          <h3>Connect to stay protected</h3>
          <p>
            Route supported browser traffic through an available VPN location. Ad
            blocking and privacy tools always work without an account.
          </p>
        </div>

        <div className="vpnActions">
          <button
            type="button"
            className="vibhavSignInBtn onDark"
            onClick={openAccount}
          >
            <VibhavLogo size={17} />
            <span>Sign in with Vibhav</span>
          </button>
          {popupMode && onDismiss && (
            <button type="button" className="vpnGhostBtn" onClick={onDismiss}>
              Maybe later
            </button>
          )}
        </div>
      </section>
    );
  }

  const presentation = mapVpnPresentation({
    signedIn: Boolean(sync.sessionId),
    local,
    status,
    identity,
    error: err,
  });

  const usage = status?.usage ?? null;
  const devices = status?.devices ?? [];
  const currentRegistered = identity
    ? (devices.find((d) => d.id === identity.id) ?? null)
    : null;
  const deviceLimit = usage?.devices ?? 0;
  const activeSlotIds = new Set(devices.slice(0, deviceLimit).map((d) => d.id));
  const currentWithinLimit = currentRegistered
    ? activeSlotIds.has(currentRegistered.id)
    : false;
  const downgradeNeeded = Boolean(status && devices.length > deviceLimit);
  const agreementsNeeded = Boolean(status && !status.accepted);
  const restricted = Boolean(status?.restricted);
  const verificationRequired = Boolean(status?.verificationRequired);
  const selectedOffline=selected!=="smart"&&!!status&&!status.locations?.some(n=>n.id===selected&&n.available);

  const serviceUnavailable = Boolean(status && !status.available);
  const enrollmentClosed = Boolean(status && !status.enrollment);
  const capacityExhausted = Boolean(status?.capacityExhausted);
  const sessionCapacityReached = Boolean(status?.sessionCapacityReached);
  const hardCutoff = Boolean(usage && usage.remaining <= 0 && !usage.afterKbps);
  const reducedSpeed = Boolean(
    usage && usage.remaining <= 0 && usage.afterKbps,
  );

  const canConnect = Boolean(
    status &&
    currentRegistered &&
    currentWithinLimit &&
    status.accepted &&
    status.available &&
    !selectedOffline &&
    status.enrollment &&
    !restricted &&
    !verificationRequired &&
    !capacityExhausted &&
    !sessionCapacityReached &&
    !downgradeNeeded &&
    !hardCutoff &&
    !sessionExpired,
  );

  async function disconnectLocal() {
    const res = (await chrome.runtime.sendMessage({
      kind: "vpn-command",
      action: "disconnect",
    })) as BrowserVpnState | undefined;
    if (res?.state) setLocal(res);
    if (res?.error || res?.state !== "Disconnected" || res.active)
      throw Error(
        res?.error ||
          res?.detail ||
          "The browser has not released the proxy. Retry Disconnect.",
      );
  }

  const handlePrimaryToggle = () => {
    if (busy || moving || primaryPending.current) return;
    primaryPending.current = true;
    return runAction(async () => {
      if (presentation.canDisconnect) {
        await disconnectLocal();
        setNote(`Disconnected from ${city}.`);
      } else {
        attempting(true);progress("Preparing connection");
        const res = (await chrome.runtime.sendMessage({
          kind: "vpn-command",
          action: "connect",
        }).finally(()=>attempting(false))) as BrowserVpnState | undefined;
        if (res?.error) throw new Error(res.error);
        if (!res?.state)
          throw Error("The browser did not confirm a VPN state. Reopen Shuttle.");
        setLocal(res);
        if (res.state === "Disconnected")
          throw Error(res.detail || "Could not connect to the VPN.");
        if (res?.state === "Connected" && res.ip) {
          setNote("Connected · Exit IP verified");
        }
      }
    }).finally(()=>{ primaryPending.current=false; });
  };

  const handleAcceptAgreements = () =>
    runAction(async () => {
      if (!status?.version) throw new Error("Policy version unavailable.");
      await callApi("consent", consentPayload(status.version));
      setChecks({});
      setNote("VPN agreements accepted.");
    });

  const handleRegister = (replace?:string) =>
    runAction(async () => {
      const idRes = (await chrome.runtime.sendMessage({
        kind: "vpn-device-identity",
      })) as (VpnDeviceIdentity & { error?: string }) | undefined;
      if (!idRes || idRes.error || !idRes.id || !idRes.proof) {
        throw new Error(
          idRes?.error || "Browser installation identity unavailable.",
        );
      }
      setIdentity({ id: idRes.id, proof: idRes.proof });
      await callApi(
        "register",
        {replace,...registerPayload(
          { id: idRes.id, proof: idRes.proof },
          label,
          navigator.platform || browserName,
        )},
      );
      setNote("This browser is now registered for Shuttle VPN.");
    });

  const handleRemoveDevice = (deviceId: string, deviceLabel: string) => {
    const isCurrent = identity?.id === deviceId;
    const confirmed = confirm(
      isCurrent
        ? `Remove "${deviceLabel}" (this browser)? Active VPN routing will disconnect, this browser's installation identity will rotate, and re-registering counts toward the 3-per-30-day replacement limit.`
        : `Remove "${deviceLabel}"? Any active VPN session on that device will be revoked immediately.`,
    );
    if (!confirmed) return;
    void runAction(async () => {
      if (isCurrent && presentation.canDisconnect) {
        await disconnectLocal();
      }
      await callApi("remove", removePayload(deviceId));
      if (isCurrent) {
        const rotated = (await chrome.runtime.sendMessage({
          kind: "vpn-device-identity",
          replace: deviceId,
        })) as (VpnDeviceIdentity & { error?: string }) | undefined;
        setIdentity(null);
        if (!rotated?.proof || !rotated.id || rotated.id === deviceId)
          throw Error(
            "Device removed. Reopen Shuttle to refresh this browser’s registration.",
          );
        {
          setIdentity({ id: rotated.id, proof: rotated.proof });
        }
      }
      setNote("Device removed.");
    });
  };

  const handleDisconnectDevice = (deviceId: string, deviceLabel: string) => {
    if (!confirm(`Disconnect active VPN session on "${deviceLabel}"?`)) return;
    void runAction(async () => {
      if (identity?.id === deviceId && presentation.canDisconnect) {
        await disconnectLocal();
      }
      await callApi("disconnect", disconnectPayload(deviceId));
      setNote("Session disconnected.");
    });
  };

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportConsent) {
      setErr(
        "Confirm that you consent to share this domain and account ID for review.",
      );
      return;
    }
    void runAction(async () => {
      const payload = reportPayload(reportDomain, reportReason, reportDetails);
      const res = await callApi<{ receipt: string }>("report", payload);
      setReportReceipt(res.receipt || "");
      setReportDomain("");
      setReportDetails("");
      setReportConsent(false);
      setNote(
        res.receipt
          ? `Review report submitted. Receipt: ${res.receipt}`
          : "Review report submitted.",
      );
    });
  };

  const resetStr = usage?.reset
    ? new Date(usage.reset).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })
    : "—";

  const live=presentation.isConnected&&!moving;
  const rate=(i:number)=>{
    if(!live)return "—";
    const stamp=Date.parse(currentRegistered?.sample_at||"");
    if(!currentRegistered||!stamp||currentRegistered.measured_node!==local.node)return local.since&&Date.now()-local.since>20000?"Delayed":"Measuring";
    const age = currentRegistered.sample_age_ms == null ? Date.now()-stamp :
      currentRegistered.sample_age_ms + performance.now()-sampleReceived.current;
    if(age>18000 || age < -1000)return "Delayed";
    const v=currentRegistered?.rates?.[i];
    return v==null?"Measuring":(v===0?"0":v<.01?"<0.01":v.toFixed(2))+" Mbps";
  };
  if (compact) {
    return (
      <div className="vpnCompactBar">
        <div className="vpnCompactLeft">
          <span
            className={"vpnDot " + presentation.badgeTone}
            aria-hidden="true"
          />
          <div>
            <strong>Shuttle VPN · {presentation.statusText}</strong>
            <small>
              {!glass.privateIP&&presentation.verifiedIp
                ? `Exit ${presentation.verifiedIp} · ${city}`
                : city}
            </small>
          </div>
        </div>
        {manage && (
          <button type="button" className="expandBtn" title="VPN settings" aria-label="VPN settings" onClick={manage}>
            <Icon name="settings" size={15}/>
          </button>
        )}
      </div>
    );
  }

  return (
    <section
      className={"vpnSurface" + (popupMode ? " popupVpn" : " dashVpn")}
      aria-label="Shuttle VPN"
    >
      <div className="vpnHead">
        <div className="vpnTitleGroup">
          <span className="vpnEyebrow">Shuttle VPN</span>
          <span className={"vpnStatusPill " + presentation.badgeTone}>
            {presentation.statusText}
          </span>
        </div>
        {popupMode && manage && (
          <button
            type="button"
            className="expandBtn" aria-label="VPN settings"
            onClick={manage}
            title="Manage VPN & Devices"
          >
            <Icon name="settings" size={15}/>
          </button>
        )}
      </div>

      {duration&&<PauseDialog vpn ads={false} close={()=>ask(false)} busy={busy} save={minutes=>void runAction(async()=>{
        ask(false);const res=await chrome.runtime.sendMessage({kind:"vpn-command",action:"pause",minutes});if(res.error)throw Error(res.error);setLocal(res);
      })}/>}
      <div className={"vpnOrbitWrap flightDeck"+(live?" flying":"")}>
        <div className="flightSummary">
        <strong>{local.state==="Reconnecting"?"Reconnecting…":moving?"Establishing a secure connection…":until?"VPN paused":live?"You’re connected":local.state==="Reconnecting"?"Reconnecting…":err||local.detail?.startsWith("Connection failed")?"Couldn’t connect":local.state==="Disconnected"?"Connect to stay protected":presentation.statusText}</strong>
        <small>{moving?stage:until?<Remaining end={until}/>:live?"Browser traffic protected":local.state==="Disconnected"?"Browser VPN is off":presentation.statusText}</small>
        {live&&local.since&&<small><Elapsed since={local.since}/> · {local.latency??"—"} ms</small>}
        </div>
        {presentation.canDisconnect || canConnect ? (
          <button
            type="button"
            className="dialButton"
            aria-label={
              presentation.canDisconnect ? "Disconnect VPN" : "Connect VPN"
            }
            disabled={busy}
            onClick={handlePrimaryToggle}
          >
            <OrbitVisual state={presentation.orbitState} />
          </button>
        ) : (
          <OrbitVisual state={presentation.orbitState} />
        )}
        <Location
          owner={sync.account?.account_id} selected={choice} reload={()=>void refresh(true)}
          status={status}
          local={local}
          busy={busy || presentation.isBusy}
          pick={(id) =>
            runAction(async () => {
              if(status?.locations?.find(n=>n.id===id)?.packOnly&&!confirm("This server uses purchased data, even when included data remains. Continue?"))return;
              const res = (await chrome.runtime.sendMessage({
                kind: "vpn-command",
                action: id,
              })) as BrowserVpnState;
              if (res.error) throw Error(res.error);
              if(id==="smart"||res.node===id)select(id);
              const leaving=status?.locations?.find(n=>n.id===id);
              if(leaving?.retireAt)setNote("This server will be retired on "+new Date(leaving.retireAt).toLocaleString()+".");
              setLocal(res);
              if (res.detail&&!leaving?.retireAt) setNote(res.detail);
            })
          }
        />
      </div>
      <div className="flightStats">
        <span>Current IP <b>{glass.privateIP?"Hidden":moving?"—":live?presentation.verifiedIp:local.state==="Disconnected"?ordinary:"—"}</b></span>
        <span>↓ Download <b>{rate(0)}</b></span><span>↑ Upload <b>{rate(1)}</b></span>
      </div>
      <Notice warning title="VPN unavailable" message={err||(!presentation.isConnected?local.detail:undefined)}/>
      <Notice warning={note.startsWith("This server will")} title={note.startsWith("This server will")?"Server is leaving":"Shuttle VPN"} message={note}/>
      {sessionExpired&&<button className="vpnInlineLink" onClick={openAccount}>Sign in again</button>}
      {restricted && (
        <div className="vpnAlert danger" role="alert">
          VPN access is restricted for this account. Contact{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </div>
      )}
      {verificationRequired && (
        <dialog ref={verifyDialog} className="verificationPrompt">
          <h2>Verification required</h2>
          <p>
            Sign in again with{" "}
            {sync.account?.info?.email || "the same Vibhav account"} to
            resume VPN access.
          </p>
          {(err || sync.error) && <p role="alert">{err || sync.error}</p>}
          <button
            type="button"
            className="vibhavSignInBtn"
            disabled={sync.status === "signing-in"}
            onClick={verify}
          >
            <VibhavLogo size={19} />
            {sync.status === "signing-in"
              ? "Waiting for sign-in…"
              : "Sign in with Vibhav"}
          </button>
          <button
            type="button"
            className="btnSecondary"
            onClick={() => verifyDialog.current?.close()}
          >
            Later
          </button>
        </dialog>
      )}
      {status?.locations?.filter(n=>n.id===selected&&n.serviceStart).map(n=><p key={n.id} role="status">{n.city} maintenance · {new Date(n.serviceStart!).toLocaleString()} – {new Date(n.serviceEnd!).toLocaleString()} {n.serviceNote}</p>)}
      {selectedOffline&&status?.available&&!local.active&&<p role="status">{city} is unavailable. Choose another location above.</p>}
      {serviceUnavailable && !restricted && (
        <div className="vpnAlert warn" role="alert">
          {status?.enrollmentMode === "disabled"
            ? "VPN enrollment is currently closed. Local ad blocking remains active."
            : "The VPN is currently unavailable. Local ad blocking remains active."}
        </div>
      )}
      {capacityExhausted && (
        <div className="vpnAlert warn" role="alert">
          Shuttle has reached its monthly server capacity limit.
        </div>
      )}
      {sessionCapacityReached && !presentation.isConnected && (
        <div className="vpnAlert warn" role="alert">
          The VPN is currently at active session capacity. Try again shortly.
        </div>
      )}
      {hardCutoff && usage && (
        <div className="vpnAlert warn" role="alert">
          Monthly {planDisplayName(usage)} allowance used (
          {formatVpnBytes(usage.highSpeedBytes)}). Resets {resetStr}.
        </div>
      )}
      {reducedSpeed && usage && (
        <div className="vpnAlert info" role="status">
          High-speed allowance used. Continuing at{" "}
          {formatVpnSpeed(usage.afterKbps)} until {resetStr}.
        </div>
      )}
      {!popupMode && status && status.securityAlerts.length > 0 && (
        <div className="vpnAlert warn" role="alert">
          <strong>Recent account security notices:</strong>{" "}
          {status.securityAlerts
            .map((a) => SECURITY_ALERT_LABELS[a.action] || a.action)
            .join(" · ")}
        </div>
      )}

      {/* Primary Action — Disconnect ALWAYS works when active, even if server status is unavailable */}
      <div className="vpnActions">
        {moving?<button className="vpnPrimaryBtn disconnect" onClick={()=>void chrome.runtime.sendMessage({kind:"vpn-command",action:"cancel"}).then(res=>{if(res.state)setLocal(res)})}>{popupMode?"Cancel":"Connecting… · Cancel"}</button>:presentation.canDisconnect ? (
          <button
            type="button"
            className="vpnPrimaryBtn disconnect"
            disabled={busy}
            onClick={handlePrimaryToggle}
          >
            {busy && primaryPending.current ? "Disconnecting…" : "Disconnect"}
          </button>
        ) : canConnect ? (
          <button
            type="button"
            className="vpnPrimaryBtn connect"
            disabled={busy}
            onClick={handlePrimaryToggle}
          >
            {busy && primaryPending.current ? "Connecting…" : until?"Resume":local.detail?.startsWith("Connection failed")?"Retry":popupMode?"Quick Connect":"Connect"}
          </button>
        ) : popupMode || verificationRequired ? (
          <button
            type="button"
            className="vpnPrimaryBtn connect"
            onClick={
              verificationRequired
                ? () => verifyDialog.current?.showModal()
                : sessionExpired
                  ? openAccount
                  : manage || openAccount
            }
          >
            {sessionExpired || verificationRequired
              ? "Sign in again"
              : agreementsNeeded
                ? "Review agreements"
                : downgradeNeeded
                  ? "Choose active devices"
                  : !currentRegistered && status
                    ? "Register this browser"
                    : "Open VPN & Devices"}
          </button>
        ) : null}
        {!moving&&(live||!!until)&&<button type="button" disabled={busy} className="vpnMiniBtn" onClick={()=>ask(true)}>{until?"Change duration":"Pause"}</button>}
      </div>

      <PrivateNote/>
      {popupMode&&<GeoQuick/>}
      {/* Membership & Allowance Meter — never invents fake defaults when server status is unavailable */}
      <div className="vpnMeterCard">
        {usage ? (
          <>
            <div className="vpnMeterRow">
              <span>Plan limit</span>
              <strong>
                {planDisplayName(usage)} · {formatVpnSpeed(usage.normalKbps)}
              </strong>
            </div>
            <div className="vpnMeterRow">
              <span>{popupMode?"Remaining":"High-speed remaining"}</span>
              <strong>
                {formatVpnBytes(usage.included ?? usage.remaining)} of{" "}
                {formatVpnBytes(usage.highSpeedBytes)}
              </strong>
            </div>
            <div className="vpnProgressTrack" aria-hidden="true">
              <div
                className={
                  "vpnProgressFill" +
                  (reducedSpeed || hardCutoff ? " warn" : "")
                }
                style={{
                  width: `${Math.min(100, Math.round(usage.percent))}%`,
                }}
              />
            </div>
            <div className="vpnMeterMeta">
              <span>Used: {formatVpnBytes(usage.bytes)}</span>
              {!!usage.purchased && (
                <span>Extra: {formatVpnBytes(usage.purchased)}</span>
              )}
              <span>Resets {resetStr}</span>
              <span>
                {devices.length} of {usage.devices} devices
              </span>
            </div>
            {!popupMode && status && (
              <div className="vpnMeterDetails">
                <span>
                  Confirmed:{" "}
                  <b>{formatVpnBytes(status.consumption.confirmed)}</b>
                </span>
                {status.pendingReservation > 0 && (
                  <span>
                    Reserved: <b>{formatVpnBytes(status.pendingReservation)}</b>
                  </span>
                )}
                {status.consumption.reduced > 0 && (
                  <span>
                    Reduced-speed:{" "}
                    <b>{formatVpnBytes(status.consumption.reduced)}</b>
                  </span>
                )}
                <span>
                  Plan speed: <b>{formatVpnSpeed(usage.normalKbps)}</b>
                </span>
              </div>
            )}
          </>
        ) : (
          <div className="vpnMeterEmpty">
            <span>
              {loading ? "Loading VPN allowance…" : "Allowance unavailable"}
            </span>
            {!loading && !sessionExpired && (
              <button
                type="button"
                className="vpnInlineLink"
                onClick={() => void refresh(false)}
              >
                Retry
              </button>
            )}
          </div>
        )}
      </div>

      {/* Dashboard-only full VPN management */}
      {!popupMode && (
        <div className="vpnDashExtras">
          {agreementsNeeded && status && (
            <div className="vpnSubCard">
              <h4>Accept VPN agreements ({status.version})</h4>
              <p>
                Review and affirmatively accept all four current Shuttle VPN
                policies before registering this browser.{" "}
                <a href={DOCS_URL} target="_blank" rel="noreferrer">
                  Read policies ↗
                </a>
              </p>
              <div className="vpnChecklist">
                {(
                  [
                    ["terms", "Terms of Service & VPN Service Terms"],
                    ["privacy", "Privacy & Cookies Policy"],
                    ["acceptable", "Acceptable Use & Gateway Safeguards"],
                    ["fair", "Fair Use & Monthly Bandwidth Rules"],
                  ] as const
                ).map(([k, text]) => (
                  <label key={k} className="vpnCheckItem">
                    <input
                      type="checkbox"
                      checked={Boolean(checks[k])}
                      onChange={(e) =>
                        setChecks((prev) => ({
                          ...prev,
                          [k]: e.target.checked,
                        }))
                      }
                    />
                    <span>{text}</span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                className="vpnPrimaryBtn connect"
                disabled={
                  busy ||
                  !["terms", "privacy", "acceptable", "fair"].every(
                    (k) => checks[k],
                  )
                }
                onClick={handleAcceptAgreements}
              >
                Accept &amp; continue
              </button>
            </div>
          )}

          {status &&
            !agreementsNeeded &&
            !currentRegistered &&
            !enrollmentClosed && (
              <div className="vpnSubCard">
                <h4>Register this browser</h4>
                <p>Each browser profile uses one slot.</p>
                <div className="vpnInlineForm">
                  <input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="My laptop"
                    maxLength={60}
                    aria-label="Browser name"
                  />
                  <button
                    type="button"
                    className="vpnPrimaryBtn connect"
                    disabled={busy||devices.length>=deviceLimit}
                    onClick={()=>handleRegister()}
                  >
                    Register browser
                  </button>
                </div>
                {devices.length>0 && (
                  <div className="vpnReplace">
                    <p>Reinstalled Shuttle? Replace your old entry instead. Its VPN ends at once, and you can do this 3 times in 30 days.</p>
                    {devices.map(d=><div className="vpnReplaceRow" key={d.id}>
                      <span><strong>{d.label}</strong><small>{d.platform}</small></span>
                      <button type="button" className="vpnMiniBtn" aria-label={"Replace "+d.label} disabled={busy} onClick={()=>{if(confirm("Replace "+d.label+"? Its VPN will disconnect immediately. This counts toward your 30-day replacement limit."))void handleRegister(d.id)}}>Replace</button>
                    </div>)}
                  </div>
                )}
              </div>
            )}

          {downgradeNeeded && usage && (
            <div className="vpnSubCard">
              <h4>
                Device limit exceeded ({devices.length} of {usage.devices})
              </h4>
              <p>
                Your {planDisplayName(usage)} plan allows {usage.devices} active
                device(s). Use <strong>Prefer</strong> on the device(s) you want
                to keep active or remove unused devices below.
              </p>
            </div>
          )}

          <div className="vpnSubCard">
            <div className="vpnSubHead">
              <h4>
                Registered devices
                {usage ? ` (${devices.length}/${usage.devices})` : ""}
              </h4>
              <button
                type="button"
                className="vpnGhostBtn small"
                disabled={loading || busy}
                onClick={() => void refresh(false)}
              >
                Refresh
              </button>
            </div>
            {devices.length ? (
              <ul className="vpnDeviceList">
                {devices.map((d) => {
                  const isCurrent = identity?.id === d.id;
                  const withinLimit = activeSlotIds.has(d.id);
                  return (
                    <li key={d.id} className="vpnDeviceRow">
                      <div>
                        <strong>
                          {d.label}
                          {isCurrent && (
                            <span className="vpnThisTag">This browser</span>
                          )}
                          {d.authorized && (
                            <span className="vpnLiveTag">Active</span>
                          )}
                          {!withinLimit && (
                            <span className="vpnOverTag">Over limit</span>
                          )}
                        </strong>
                        <small>
                          {d.platform || "Browser"} ·{" "}
                          {formatVpnBytes(Number(d.bytes || 0))} used
                          {d.last_seen
                            ? ` · Last seen ${new Date(d.last_seen).toLocaleDateString()}`
                            : ""}
                        </small>
                      </div>
                      <div className="vpnDeviceBtns">
                        {renameId === d.id ? (
                          <>
                            <input
                              value={renameVal}
                              onChange={(e) => setRenameVal(e.target.value)}
                              maxLength={60}
                              aria-label="New device name"
                            />
                            <button
                              type="button"
                              disabled={busy || !renameVal.trim()}
                              onClick={() =>
                                runAction(async () => {
                                  await callApi(
                                    "rename",
                                    renamePayload(d.id, renameVal),
                                  );
                                  setRenameId("");
                                  setNote("Device renamed.");
                                })
                              }
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenameId("")}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            {downgradeNeeded && !withinLimit && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  runAction(async () => {
                                    await callApi(
                                      "prefer",
                                      preferPayload(d.id),
                                    );
                                    setNote(
                                      `${d.label} prioritized for your active slots.`,
                                    );
                                  })
                                }
                              >
                                Prefer
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setRenameId(d.id);
                                setRenameVal(d.label || "");
                              }}
                            >
                              Rename
                            </button>
                            {d.authorized && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleDisconnectDevice(d.id, d.label)
                                }
                              >
                                Disconnect
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRemoveDevice(d.id, d.label)}
                            >
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="vpnMutedText">
                {loading ? "Loading devices…" : "No registered devices yet."}
              </p>
            )}
          </div>

          {sync.account && (
            <FlightSettings
              key={"flight" + sync.account.account_id}
              owner={sync.account.account_id}
              local={local}
              status={status}
            />
          )}
          {sync.account && (
            <BypassList
              owner={sync.account.account_id}
              key={sync.account.account_id}
            />
          )}
          <div className="vpnSubCard">
            <div className="vpnSubHead">
              <div>
                <h4>Browser Kill Switch</h4>
                <small>
                  Hold new supported browser requests if the VPN tunnel drops
                  unexpectedly until you reconnect or choose Disconnect. Direct sites and control requests stay direct. This browser only. Cannot protect existing streams, other apps or a disabled extension.
                </small>
              </div>
              <button
                type="button"
                className="switch"
                role="switch"
                aria-label="Browser Kill Switch"
                aria-checked={hold}
                onClick={toggleHold}
              >
                <i />
              </button>
            </div>
            <details className="autoPrefs"><summary>Connection diagnostics</summary>
            <p>Browser route · {local.state} · {city}</p>
            <p>Verified exit · {live?presentation.verifiedIp:"Not verified"}</p>
            <p>Traffic sample · {live&&currentRegistered?.sample_at?new Date(currentRegistered.sample_at).toLocaleTimeString():"Waiting for data"}</p>
            <p>Server latency · {local.latency==null?"No recent measurement":local.latency+" ms"}</p>
            <button className="vpnMiniBtn" disabled={busy} onClick={()=>void refresh(true)}>Refresh status</button>
            </details>
            <div className="row"><span><b>Auto failover</b><small>Try another eligible server after repeated network errors. Manual choices stay fixed. Auto skips locations that require a data pack.</small></span>
            <button className="switch" role="switch" aria-label="Auto failover" aria-checked={failover} onClick={()=>{void chrome.storage.local.set({vpnFailover:!failover});setFailover(!failover)}}><i/></button>
            </div>
          </div>

          <div className="vpnSubCard">
            <div className="vpnSubHead">
              <div>
                <h4>Blocked destination review</h4>
                <small>
                  Submit a domain blocked by VPN safeguards for review,
                  or email{" "}
                  <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
                </small>
              </div>
              <button
                type="button"
                className="vpnGhostBtn small"
                onClick={() => setReportOpen(!reportOpen)}
              >
                {reportOpen ? "Close" : "Report issue"}
              </button>
            </div>
            {reportReceipt && (
              <p className="vpnReceiptNote">
                Last receipt: <code>{reportReceipt}</code>
              </p>
            )}
            {reportOpen && (
              <form className="vpnReportForm" onSubmit={handleSubmitReport}>
                <input
                  value={reportDomain}
                  onChange={(e) => setReportDomain(e.target.value)}
                  placeholder="example.com"
                  aria-label="Blocked domain"
                  required
                />
                <div role="group" aria-label="Warning category" className="choiceTiles">{VPN_REPORT_REASONS.map(r=><button key={r} type="button" aria-pressed={reportReason===r} onClick={()=>setReportReason(r)}>{REPORT_REASON_LABELS[r]}</button>)}</div>
                <textarea
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Optional details (no passwords or personal data, max 500 chars)"
                  rows={2}
                  maxLength={500}
                />
                <label className="vpnCheckItem">
                  <input
                    type="checkbox"
                    checked={reportConsent}
                    onChange={(e) => setReportConsent(e.target.checked)}
                  />
                  <span>
                    I consent to send this domain, warning category, optional
                    note, and my account ID to Shuttle support for review
                    (purged after 30 days).
                  </span>
                </label>
                <button
                  type="submit"
                  className="vpnPrimaryBtn connect"
                  disabled={
                    busy || !reportConsent || !isValidReportDomain(reportDomain)
                  }
                >
                  Submit report
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function FlightSettings({
  owner,
  local,
  status,
}: {
  owner: string;
  local: BrowserVpnState;
  status?: VpnStatus | null;
}) {
  const key = "flight:" + owner;
  const [geo, setGeo] = useState(false);
  useEffect(() => {
    void chrome.storage.local
      .get("vpnGeoEnabled")
      .then((d) => setGeo(d.vpnGeoEnabled === true));
  }, []);
  const [prefs, set] = useState({
    auto: false,
    enabled: false,
    days: [1, 2, 3, 4, 5],
    start: "09:00",
    end: "17:00",
    alerts: true,
  });
  const [ready, load] = useState(false),
    [message, say] = useState("");
  useEffect(() => {
    void chrome.storage.local.get(key).then((d) => {
      if (d[key]) set((p) => ({ ...p, ...(d[key] as typeof p) }));
      load(true);
    });
  }, [key]);
  function save(change: Partial<typeof prefs>) {
    const next = { ...prefs, ...change };
    set(next);
    void chrome.storage.local
      .set({ [key]: next })
      .catch(() => say("Could not save preferences."));
  }
  const usage = status?.usage;
  useEffect(() => {
    if (!ready || !usage) return;
    const flag = "lastAllowance:" + owner;
    void chrome.storage.local.get(flag).then((d) => {
      const last = d[flag] as { reset: string; extra: number } | undefined;
      if (last && prefs.alerts) {
        if (last.reset !== usage.reset)
          say("Your monthly allowance has reset.");
        else if (last.extra < (usage.purchased || 0))
          say("Extra data balance updated.");
      }
      return chrome.storage.local.set({
        [flag]: { reset: usage.reset, extra: usage.purchased || 0 },
      });
    });
  }, [owner, ready, usage?.reset, usage?.purchased, prefs.alerts]);
  const next = Array.from({ length: 8 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() + i);
    const [h, m] = prefs.start.split(":").map(Number);
    date.setHours(h, m, 0, 0);
    return date;
  }).find((d) => prefs.days.includes(d.getDay()) && d.getTime() > Date.now());
  return (
    <section className="vpnSubCard flight">
      <h4>Browser location</h4>
      <Setting name="Geo Spoof" about="Match your browser location to your VPN location">
        <Switch label="Geo Spoof" on={geo} click={() => void chrome.storage.local.set({ vpnGeoEnabled: !geo }).then(() => setGeo(!geo))} />
      </Setting>
      <small>
        Allow Location for each site in Chrome. Until a VPN location is verified, requests stay blocked. Reload tabs opened before installation. System GPS is unchanged.
      </small>
      <h4>Automatic connections</h4>
      <fieldset disabled={!ready}>
        <Setting name="Connect when the browser starts" about="Turns the VPN on by itself">
          <Switch label="Connect when the browser starts" on={prefs.auto} disabled={!ready} click={() => save({ auto: !prefs.auto })} />
        </Setting>
        <Setting name="Use a weekly schedule" about="Connects and disconnects at the times you choose">
          <Switch label="Use a weekly schedule" on={prefs.enabled} disabled={!ready} click={() => save({ enabled: !prefs.enabled })} />
        </Setting>
        {prefs.enabled && (
          <>
            <div className="days">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
                <button
                  key={d}
                  aria-pressed={prefs.days.includes(i)}
                  onClick={() =>
                    save({
                      days: prefs.days.includes(i)
                        ? prefs.days.filter((n) => n !== i)
                        : [...prefs.days, i],
                    })
                  }
                >
                  {d}
                </button>
              ))}
            </div>
            <div className="scheduleTimes">
            <label>
              From{" "}
              <input
                type="time"
                value={prefs.start}
                onChange={(e) =>
                  e.target.value && save({ start: e.target.value })
                }
              />
            </label>
            <label>
              Until{" "}
              <input
                type="time"
                value={prefs.end}
                onChange={(e) =>
                  e.target.value && save({ end: e.target.value })
                }
              />
            </label>
            </div>
            <p>
              {prefs.start === prefs.end || !next
                ? "Choose a day and two different times."
                : "Next start · " + next.toLocaleString()}
              . The browser must be open. Local time applies. Manual disconnect skips
              the current window until the browser restarts.
            </p>
          </>
        )}
        <Setting name="Show allowance alerts" about="Tells you when half, 80% or all of your data is used">
          <Switch label="Show allowance alerts" on={prefs.alerts} disabled={!ready} click={() => save({ alerts: !prefs.alerts })} />
        </Setting>
      </fieldset>
      {prefs.alerts && usage && usage.percent >= 50 && (
        <p role="status">
          {usage.percent >= 100
            ? "All"
            : usage.percent >= 80
              ? "80% or more"
              : "Half or more"}{" "}
          of your monthly data used. Resets{" "}
          {new Date(usage.reset).toLocaleDateString()}.
        </p>
      )}
      <p>
        <a
          href="https://shuttle.vibhav.app/dashboard#billing"
          target="_blank"
          rel="noreferrer"
        >
          Manage billing and additional data ↗
        </a>
      </p>
      <h4>Connection check</h4>
      <p>
        {status?.restricted
          ? "Account restricted"
          : status?.accepted
            ? "Agreements accepted"
            : "Check agreements"}{" "}
        · {status?.available ? "VPN available" : "Check availability"} ·{" "}
        {local.state}
      </p>
      {local.checked && (
        <p>
          {local.ip} · {local.latency} ms round trip via{" "}
          {local.city||status?.locations?.find(n=>n.id===local.node)?.city||local.node} · Checked{" "}
          {new Date(local.checked).toLocaleTimeString()} ·{" "}
          {Math.max(
            0,
            Math.floor((Date.now() - (local.since || Date.now())) / 60000),
          )}{" "}
          min connected
        </p>
      )}
      <button
        className="vpnSecondaryBtn"
        disabled={!local.active}
        onClick={async () => {
          say("Checking…");
          const res = await chrome.runtime.sendMessage({
            kind: "vpn-command",
            action: "check",
          });
          say(
            res?.state === "Connected"
              ? (local.city||status?.locations?.find(n=>n.id===local.node)?.city) + " exit verified"
              : res?.detail || "Reconnect and try again",
          );
        }}
      >
        Check connection
      </button>{" "}
      <Notice message={message}/>
    </section>
  );
}
