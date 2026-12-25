import {Notice} from "./Notice";
import React,{useState} from "react";
import {backup,readBackup} from "./backup";
import type {Settings} from "./state";
import {firefox} from "./target";

const releases="https://shuttle.vibhavgpt.com/download.html";
type Published={version:string;notes?:string;store?:boolean};
const installed=()=>chrome.runtime.getManifest().version;
const isNew=(v:string)=>v.localeCompare(installed(),"en",{numeric:true})>0;
async function latest(manual=false):Promise<Published|null>{
 // Firefox has no update check for extensions, and a website build is for Chromium only.
 if(firefox)return null;
 const store=!!chrome.runtime.getManifest().update_url;
 const cached=(await chrome.storage.local.get("publishedBuild")).publishedBuild as {at:number;result:Published|null;store:boolean}|undefined;
 if(!manual&&cached&&cached.store===store&&Date.now()-cached.at<86400000)return cached.result;
 let result:Published|null=null;
 if(store){
   const info=await chrome.runtime.requestUpdateCheck();
   if(info.status==="throttled")throw Error();
   result={version:info.version||installed(),store:true};
 }else{
   const res=await fetch("https://shuttle.vibhavgpt.com/api/release",{credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(6500)});
   if(!res.ok)throw Error();
   const data=await res.json();
   if(/^\d+\.\d+\.\d+$/.test(data.version)&&data.download==="/downloads/shuttle-"+data.version+".zip")result={version:data.version,notes:data.notes};
 }
 await chrome.storage.local.set({publishedBuild:{at:Date.now(),store,result}});
 return result
}
export function UpdateNotice({compact=false}:{compact?:boolean}){
 const [item,set]=useState<Published|null>(null);
 React.useEffect(()=>{void latest().then(set).catch(()=>{})},[]);
 if(!item||!isNew(item.version))return null;
 return <><Notice title="Update available" message={"Shuttle "+item.version+" is available."}/><a className="updateLink" title={"Shuttle "+item.version+" available"} href={chrome.runtime.getURL("dashboard.html#About")} target="_blank" rel="noreferrer">{compact?"Update":"Shuttle "+item.version+" available · Read release notes"}</a></>
}
export function Updates({s,apply}:{s:Settings;apply:(value:unknown)=>Promise<boolean>}) {
  const [notice,msg]=useState(""),[result,show]=useState(""),[busy,wait]=useState(false);
  async function check(manual=true){
    wait(true);
    try{
      const data=await latest(manual);
      if(manual||data&&isNew(data.version)) show(!data?"No newer manual build announced.":"Latest "+data.version+" · "+(isNew(data.version)?data.store?"Your browser will apply the update.":"Download and extract to the same folder, then reload Shuttle on the extensions page. Keep the existing installation.":"Up to date.")+" "+(data.notes||""));
    }catch{if(manual)show("Update check unavailable. Try again later.")}
    finally{wait(false)}
  }
  React.useEffect(()=>{void check(false)},[]);
  return <>
    <section className="settingsCard">
      <div className="cardHeader">
        <div><h2>What’s new in {installed()}</h2></div>
        <div className="rowControls">
          <a href={releases} target="_blank" rel="noreferrer">Shuttle downloads ↗</a>
          {!firefox&&<button type="button" className="btnSecondary" disabled={busy} onClick={()=>void check()}>{busy?"Checking…":"Check for updates"}</button>}
        </div>
      </div>
      <ul className="whatsNew">
        {firefox&&<li><b>The VPN is here.</b> Sign in under Account &amp; Sync to connect. Private windows join after you allow Shuttle to run there.</li>}
        <li><b>A new glass look.</b> The panel, dashboard and warning page are redrawn for light and dark.</li>
        <li><b>Simple or Full.</b> Simple shows one big button and four switches. Full keeps every control. Switch in Appearance.</li>
        <li><b>A short setup.</b> Choose your colors, layout and protection once. Run it again from About.</li>
        <li><b>A better ad-blocking algorithm.</b> It reads more kinds of filters, drops fewer of them and stays fast on busy pages.</li>
        <li><b>Cleaner MSN and YouTube.</b> Sponsored cards leave MSN, and ads leave YouTube videos and feeds before the page reads them.</li>
        <li><b>More filter sets.</b> There are new sets for ads, privacy, harmful sites, cookie notices and pop-in boxes.</li>
        <li><b>Fewer broken pages.</b> More pages that wait for a blocked script get a harmless local answer.</li>
        <li><b>Clearer warnings.</b> Scam sites on a filter list open the Shuttle warning page, and Visit Anyway works there.</li>
      </ul>
      <details className="moreLists"><summary>Earlier versions</summary>
      <p><b>2.3.0</b> · Filter lists for 16 regions, site controls, Always hide, live requests, daily filter updates, browser log-in with a code and a simpler dashboard.</p>
      <p><b>2.2.0</b> · Pause the VPN, save favorite locations and check upload and download speeds on supported servers.</p>
      <p><b>2.1.1</b> · Pause Ad Block on a timer and manage Website Rules in the dashboard.</p>
      <p><b>2.1.0</b> · Browse servers by country, select Auto and see upcoming retirements.</p>
      <p><b>2.0.0</b> · Beyond Protection. Chicago and San Francisco, optional Geo Spoof, verified VPN badge, automatic connection schedules, faster settings shortcuts and a new Chicago dial.</p>
      <p><b>1.7.0</b> · Refined. Three Ad Block modes, smoother reading, optional activity charts and five-minute account sync.</p>
      <p><b>1.6.1</b> · A New Orbit. Per-tab identity profiles, reliable reading preferences and clearer VPN connection states.</p>
      <p><b>1.5.0</b> · Clearer VPN recovery and a personal dashboard focused on your devices and usage.</p>
      <p><b>1.4.0</b> · Self-service VPN, monthly usage details and connection recovery controls.</p>
      <p><b>1.3.0</b> · US-1 session renewal, restart recovery, device selection and blocked-site review.</p>
      <p><b>1.2.0</b> · Metered US-1 gateway and device registration.</p>
      <p><b>1.1.0</b> · Timed blocker pauses, VPN plan and usage preview, and device management.</p>
      <p><b>1.0.1</b> · Ad Block now includes three Intelligent Analysis levels and an illustrated walkthrough.</p>
      <p><b>1.0.0</b> · Stable release: My filters, a complete settings panel, lighter permissions and Chrome Web Store packaging.</p>
      <p><b>0.15.11</b> · ZIP backups, improved page colors and manual update checks.<br/><b>0.15.10</b> · Optional setup tour and sync sign-in.<br/><b>0.15.9</b> · Link Cleaner for page links, copy and paste.</p>
      </details>
      <Notice message={result}/>
    </section>
    <section className="settingsCard">
      <h2>Settings backup</h2>
      <p className="mutedCopy">Moves your protections, filters, site rules and appearance to another browser. The ZIP contains your site lists, so keep it private.</p>
      <div className="rowControls">
        <button type="button" className="btnSecondary" onClick={()=>{
          const a=document.createElement("a");
          a.href=URL.createObjectURL(new Blob([backup(s)],{type:"application/zip"}));
          a.download="shuttle-settings.zip";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        }}>Export ZIP</button>
        <button type="button" className="btnSecondary" onClick={()=>document.getElementById("backupFile")?.click()}>Import ZIP</button>
        <input hidden id="backupFile" type="file" accept=".zip" onChange={async e=>{
          const f=e.target.files?.[0];e.target.value="";msg("");if(!f)return;
          try{
            const data=await readBackup(f);
            if(confirm("Replace current settings and site rules? Imported protection is "+(data.on?"ON":"OFF")+". Sites with protection off: "+data.trusted.length+". Blocked and allowed hosts: "+data.custom.length+". Changes may sync across devices. Only import backups you trust.") && await apply(data)) msg("Settings restored. Reload open pages to apply all changes.");
          }catch(err){msg((err as Error).message)}
        }}/>
      </div><Notice message={notice}/>
    </section>
  </>;
}
