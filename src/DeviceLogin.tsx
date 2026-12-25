import {useState,useEffect} from "react";
import {allowAccount} from "./consent";

export function DeviceLogin({signedIn}:{signedIn:boolean}){
 const [code,setCode]=useState(""),[note,say]=useState(""),[busy,wait]=useState(false);
 const [review,setReview]=useState<{device:string;review:string}|null>(null);
 const [expires,end]=useState(0);
 useEffect(()=>{
  if(!expires)return;
  const timer=setTimeout(()=>{setCode("");end(0);say("Code expired. Request a new one.")},Math.max(0,expires-Date.now()));
  return ()=>clearTimeout(timer)
 },[expires]);
 async function submit(){
  wait(true);say("");
  try{
   if(!signedIn)await allowAccount();
   const r=await chrome.runtime.sendMessage({kind:"device-login",action:signedIn?(review?"approve":"review"):"start",code,review:review?.review});
   if(!r||r.error)throw Error(r?.error||"Please try again.");
   if(!signedIn){setCode(r.code);end(Date.parse(r.expires))}
   else if(review){setReview(null);setCode("");say("Approved. Return to the new device.")}
   else setReview(r);
  }catch(e){say((e as Error).message);setReview(null)}finally{wait(false)}
 }
 return <div className="deviceLogin">
 {signedIn?<><h3>Sign in another device</h3><input aria-label="Device login code" disabled={busy} maxLength={10} placeholder="ABCD EFGH" value={code} onChange={e=>{setCode(e.target.value.toUpperCase());setReview(null);say("")}}/>
 {review&&<p><strong>{review.device}</strong><br/>Approve only if you started this login on your device. This gives access to your account.</p>}</>:code?<><strong>{code.slice(0,4)} {code.slice(4)}</strong><p>Enter this code on your signed-in device under Account &amp; Sync or on the Shuttle website. Expires at {new Date(expires).toLocaleTimeString()}.</p></>:null}
 <button type="button" className="btnSecondary" disabled={busy||!!expires} onClick={submit}>{signedIn?review?"Approve login":"Review device":expires?"Waiting for approval…":"Log in with a code"}</button>
 <span role="status">{note}</span></div>
}
