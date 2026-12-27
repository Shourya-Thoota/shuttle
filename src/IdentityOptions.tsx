import {useEffect,useState} from "react";
import {options,type Options} from "./identity";

export function IdentityOptions({exceptions}:{exceptions:()=>void}){
 const [prefs,set]=useState<Options>(),[message,report]=useState("");
 useEffect(()=>{void chrome.storage.local.get("identityOptions").then(d=>set(options(d.identityOptions)))},[]);
 if(!prefs)return null;
 async function save(next:Options){
   try{
     await chrome.storage.local.set({identityOptions:next});
     set(next);report("Saved. Reload open tabs to apply.");
   }catch{report("Could not save changes. Try again.")}
 }
 return <fieldset className="identityChoices"><legend>Fingerprint protection</legend>
 {(["Standard","Advanced","Maximum"] as const).map((level,i)=>
  <label key={level}><input type="radio" name="identityLevel" checked={prefs.level===level} onChange={()=>void save({...prefs,level})}/>
    <span><b>{level}</b><small>{["Report common CPU and memory values. Best for everyday browsing.","Also mask graphics details and vary canvas reads by site and browser session.","Also limit local font discovery and vary audio analysis. Some creative tools may be affected."][i]}</small></span>
  </label>)}
 <label><input type="checkbox" checked={prefs.align} onChange={e=>void save({...prefs,align:e.target.checked})}/>
 <span>Use VPN time zone for Intl formatting<small>Uses supported cities when a page opens. Reload after switching. System time and Date APIs stay unchanged.</small></span></label>
 <div><button className="btnSecondary" onClick={exceptions}>Site exceptions</button>
 <button className="btnSecondary" onClick={async()=>{
   try{await chrome.storage.session.remove("identitySecret");report("Identity reset. Reload open tabs to use the new values.")}
   catch{report("Could not reset. Try again.")}
 }}>Reset randomized identity</button></div>
 <small role="status">{message||"Applies in this browser while Identity Protection is on. It cannot prevent every form of tracking."}</small>
 </fieldset>
}
