import {useEffect,useState,useRef} from "react";
import {Setting,Switch} from "./ui";
import {SYNC_ENABLED} from "./sync";
const options={
 dense:["Compact popup","Smaller rows, so more fits in the panel"],
 opaque:["Reduce transparency","Solid surfaces instead of glass"],
 privateIP:["Hide IP addresses","Useful when you share your screen"],
 adaptive:["Connection colors","The VPN panel turns green while you are connected"],
 tones:["Connection sounds","A short tone when the VPN connects or disconnects"],
};
const initial={dense:false,opaque:false,privateIP:false,adaptive:true,tones:false};
export function useGlass(){
 const [prefs,set]=useState(initial);
 useEffect(()=>{
  function apply(p:Partial<typeof initial>){
   const next={...initial,...p};set(next);
   for(const [name,on] of Object.entries(next)) document.documentElement.dataset[name]=String(on);
  }
  const listener=(d:Record<string,chrome.storage.StorageChange>,area:string)=>{if(area==="local"&&d.glass)apply(d.glass.newValue as typeof initial)};
  chrome.storage.onChanged.addListener(listener);
  chrome.storage.local.get("glass").then(d=>apply(d.glass as typeof initial));
  return ()=>chrome.storage.onChanged.removeListener(listener)
 },[]);
 return prefs;
}
export function GlassSettings(){
 const p=useGlass();
 return <section className="glassSettings">{(Object.keys(options) as (keyof typeof initial)[]).filter(k=>SYNC_ENABLED||k==="dense"||k==="opaque").map(k=><Setting key={k} name={options[k][0]} about={options[k][1]}><Switch label={options[k][0]} on={p[k]} click={()=>void chrome.storage.local.set({glass:{...p,[k]:!p[k]}})}/></Setting>)}</section>
}
export function Quality({ms,node}:{ms?:number;node?:string}){
 const [rating,set]=useState({level:4,avg:0,node:""});
 useEffect(()=>{
  if(!node||ms==null||!Number.isFinite(ms)||ms<0){set({level:4,avg:0,node:""});return}
  set(old=>{
   const avg=old.node===node?old.avg*.65+ms*.35:ms;
   const thresholds=[80,160,300,Infinity];
   const level=thresholds.findIndex(x=>avg<x);
   const stable=old.node===node&&Math.abs(avg-thresholds[Math.min(old.level,level)])<8;
   return {level:stable?old.level:level,avg,node}
  })
 },[ms,node]);
 const i=node===rating.node?rating.level:4;
 const label=["Excellent","Good","Fair","Poor","Unknown"][i]+" · "+(i===4?"No latency measurement":Math.round(rating.avg)+" ms smoothed latency");
 return <span role="img" className="qualityDot" title={label} aria-label={label} style={{background:["#4cdaaa","#ffdc62","#ff943d","#ff5966","#98a6bb"][i]}}/>
}
export function useTone(state:string,enabled:boolean){
 const previous=useRef(""),last=useRef(0);
 useEffect(()=>{
  const from=previous.current;previous.current=state;
  if(!enabled||!from||from===state||Date.now()-last.current<4000||!(state==="Connected"||state==="Disconnected"&&from==="Connected"))return;
  last.current=Date.now();
  const ctx=new AudioContext(),osc=ctx.createOscillator(),gain=ctx.createGain(),t=ctx.currentTime;
  osc.frequency.value=440;osc.frequency.exponentialRampToValueAtTime(state==="Connected"?660:330,t+.13);
  gain.gain.value=.025;gain.gain.exponentialRampToValueAtTime(.0001,t+.19);
  osc.connect(gain).connect(ctx.destination);osc.onended=()=>void ctx.close();osc.start();osc.stop(t+.2);
 },[state,enabled])
}
