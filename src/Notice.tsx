import React,{useEffect,useRef} from "react";
import {Icon} from "./icons";

// A single transient surface, including when a native modal occupies the top layer.
let active:HTMLElement|null=null;
export function Notice({title="Shuttle",message,warning=false,children,onDismiss}:{onDismiss?:()=>void;title?:string;message?:string;warning?:boolean;children?:React.ReactNode}){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   const el=ref.current;
   if(!el||!message)return;
   if(active&&active!==el&&active.dataset.key===el.dataset.key)return;
   active?.hidePopover();active=el;
   el.classList.remove("depart");
   el.showPopover();
   const line=el.querySelector("rect")!;
   if(warning){line.style.visibility="hidden";return ()=>{if(active===el)active=null;el.hidePopover()}}
   line.style.visibility="";const duration=3820;
   const motion=line.animate?.([{strokeDashoffset:"0"},{strokeDashoffset:"1"}],{duration,fill:"forwards"});
   let timeout:number|undefined;
   const finish=()=>{el.classList.add("depart");timeout=window.setTimeout(()=>{el.hidePopover();if(active===el){active=null;onDismiss?.()}},220)};
   const update=()=>{if(!motion||motion.playState==="finished")return;
     if(el.matches(":hover,:focus-within"))motion.pause();else motion.play()};
   const events=["mouseenter","mouseleave","focusin","focusout"];
   events.forEach(e=>el.addEventListener(e,update));
   if(motion){motion.onfinish=finish;update()}else timeout=window.setTimeout(finish,duration);
   return()=>{events.forEach(e=>el.removeEventListener(e,update));motion?.cancel();clearTimeout(timeout);if(active===el)active=null;el.hidePopover()};
 },[message,title,warning]);
 if(!message)return null;
 return <div ref={ref} popover="manual" data-key={title+message} className={"shuttleNotice"+(warning?" warning":"")} role={warning?"alert":"status"}>
 <svg className="noticeTimer" aria-hidden="true"><rect x="1" y="1" rx="14" pathLength="1" strokeDasharray="1" fill="none" stroke="currentColor" strokeWidth="2"/></svg>
 <Icon name={warning?"shieldAlert":"shieldCheck"} size={20}/>
 <span><strong>{title}</strong>{message}</span>{children}
 <button type="button" aria-label="Dismiss notification" onClick={()=>{ref.current?.hidePopover();onDismiss?.()}}><Icon name="close" size={17}/></button>
 </div>
}
