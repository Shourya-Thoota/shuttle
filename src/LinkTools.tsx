import {useState,useEffect} from "react";
import {countClean} from "./links";
import {firefox} from "./target";

export function LinkTools(){
 const [values,set]=useState<number[]>([]),[url,input]=useState(""),[result,output]=useState(""),[busy,wait]=useState(false),[error,report]=useState("");
 useEffect(()=>{
   const read=()=>void chrome.storage.local.get("linkTotals").then(d=>set(d.linkTotals as number[]||[]));
   read();
   chrome.storage.local.onChanged.addListener(read);
   return ()=>chrome.storage.local.onChanged.removeListener(read);
 },[]);
 async function resolve(){
   wait(true);output("");report("");
   try{
     if(!await chrome.permissions.request({permissions:["nativeMessaging"]}))throw Error("Permission declined.");
     const reply=await chrome.runtime.sendNativeMessage("com.vibhavgpt.shuttle",{url:url.trim()});
     if(!reply?.url||!/^https?:\/\//i.test(reply.url)){
       report("No safe redirect found. Your clipboard is unchanged.");return;
     }
     output(countClean(reply.url,undefined,true));
   }catch{report("Allow access and install the Shuttle link helper on this computer to check redirects.")}
   finally{wait(false)}
 }
 return <details className="linkTools"><summary>Link Cleaner activity{!firefox&&" and short links"}</summary>
 {["Links cleaned","Tracking codes removed","Short links resolved","Redirects skipped"].map((s,i)=><div className="row" key={s}><span>{s}</span><b>{(values[i]||0).toLocaleString()}</b></div>)}
 <button type="button" className="btnSecondary" onClick={()=>void chrome.storage.local.remove("linkTotals")}>Reset counts</button>
 {!firefox&&<><h3>Check a short link</h3>
 <p className="mutedCopy">The optional local helper contacts each site directly, outside the browser VPN. Only check public links you trust. The helper sends no cookies.</p>
 <input aria-label="Short link" type="url" placeholder="https://tiny.cc/…" disabled={busy} value={url} onChange={e=>{input(e.target.value);output("");report("")}}/>
 <button type="button" className="btnSecondary" disabled={busy||!url.trim()} onClick={resolve}>{busy?"Checking…":"Check destination"}</button>
 {result&&<><p>{result}</p><button type="button" className="btnSecondary" onClick={()=>navigator.clipboard.writeText(result).then(()=>report("Copied"),()=>report("Select the link above and copy it manually."))}>Copy clean link</button></>}
 <p role="status">{error}</p></>}</details>
}
