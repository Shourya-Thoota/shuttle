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
   if(warning)return ()=>{if(active===el)active=null;el.hidePopover()};
   const duration=3820;
   // An animation that shows nothing. It is a timer that can wait while the pointer is on the message.
   const motion=el.animate?.([],{duration});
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
 <Icon name={warning?"shieldAlert":"shieldCheck"} size={20}/>
 <span><strong>{title}</strong>{message}</span>{children}
 <button type="button" aria-label="Dismiss notification" onClick={()=>{ref.current?.hidePopover();onDismiss?.()}}><Icon name="close" size={17}/></button>
 </div>
}
