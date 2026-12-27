import {getDomain} from "tldts";
import {covers,migrate} from "./state";

export type Options={level:"Standard"|"Advanced"|"Maximum";align:boolean};
export function options(raw:unknown):Options{
  const p=raw as Options|undefined;
  return {level:p?.level==="Advanced"||p?.level==="Maximum"?p.level:"Standard",align:p?.align===true};
}

// The session secret stays in trusted extension contexts. No site history is stored.
export async function siteSeed(secret:number[],host:string){
  const domain=getDomain(host,{allowPrivateDomains:true})||host;
  const key=await crypto.subtle.importKey("raw",new Uint8Array(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return new DataView(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(domain))).getUint32(0);
}
const zones=new Map(Object.entries({
  Toronto:"America/Toronto",Chicago:"America/Chicago","San Francisco":"America/Los_Angeles",
  "New York":"America/New_York",Ashburn:"America/New_York",Brussels:"Europe/Brussels",London:"Europe/London"
}));
let initializing:Promise<number[]>|undefined;
async function createSecret(){
  const bytes=Array.from(crypto.getRandomValues(new Uint8Array(32)));
  await chrome.storage.session.set({identitySecret:bytes});
  return bytes;
}
export async function protect(sender:chrome.runtime.MessageSender){
  const tabId=sender.tab?.id,documentId=sender.documentId,url=sender.tab?.url;
  if(tabId==null||!documentId||!url||!/^https?:\/\//.test(url)||!/^https?:\/\//.test(sender.url||""))return;
  const host=new URL(url).hostname.replace(/\.$/,"");
  const data=await chrome.storage.local.get(["cosmetic","identityOptions"]);
  const s=migrate(data.cosmetic as Parameters<typeof migrate>[0]);
  if(!s.on||!s.identity||s.trusted.some(h=>covers(h,host))||
     Object.entries(s.websiteRules).some(([h,r])=>covers(h,host)&&(r.level==="Off"||r.identity===false)))return;
  const {level,align}=options(data.identityOptions);
  const session=await chrome.storage.session.get(["identitySecret","vpnView"]);
  const view=session.vpnView as {state:string;city:string;checked:number}|undefined;
  const zone=align&&view?.state==="Connected"&&Date.now()-view.checked<45000?zones.get(view.city):undefined;
  const seed=level==="Standard"?0:await siteSeed((session.identitySecret as number[])||
    await (initializing??=createSecret().finally(()=>{initializing=undefined})),host);
  await chrome.scripting.executeScript({world:"MAIN",target:{tabId,documentIds:[documentId]},func:install,args:[level,seed,zone||""]});
}

// Injected by value. Do not capture worker bindings, credentials or a global seed.
export function install(level:Options["level"],seed:number,zone:string){
  const nav=Object.getPrototypeOf(navigator);
  for(const [key,value] of [["hardwareConcurrency",4],["deviceMemory",8]] as const){
    const descriptor=Object.getOwnPropertyDescriptor(nav,key);
    if(descriptor?.configurable)Object.defineProperty(nav,key,{...descriptor,get:()=>value});
  }
  if(zone){
    const Native=Intl.DateTimeFormat;
    const defaults=(args:unknown[])=>{
      const opts=args[1] as Intl.DateTimeFormatOptions|undefined;
      return opts?.timeZone!==undefined?args:[args[0],{...opts,timeZone:zone}];
    };
    Intl.DateTimeFormat=new Proxy(Native,{
      construct:(target,args,newTarget)=>Reflect.construct(target,defaults(args),newTarget),
      apply:(target,receiver,args)=>Reflect.apply(target,receiver,defaults(args))
    });
  }
  if(level==="Standard")return;
  for(const gl of [window.WebGLRenderingContext,window.WebGL2RenderingContext]){
    if(!gl)continue;
    const original=gl.prototype.getParameter;
    gl.prototype.getParameter=function(id:number){
      const result=original.call(this,id);
      if(typeof result==="string"&&(id===37445||id===37446))return id===37445?"WebKit":"WebKit WebGL";
      return result;
    };
  }
  // Alter only returned pixels, consistently for partial and full reads.
  const ctx=window.CanvasRenderingContext2D?.prototype;
  if(ctx){
    const read=ctx.getImageData;
    ctx.getImageData=function(...args:Parameters<typeof read>){
      const image=read.apply(this,args),d=image.data;
      if(!(d instanceof Uint8ClampedArray)||image.width*image.height>4194304)return image;
      const x0=Math.trunc(args[0])+Math.min(0,Math.trunc(args[2]));
      const y0=Math.trunc(args[1])+Math.min(0,Math.trunc(args[3]));
      for(let y=0;y<image.height;y++){
        let h=(seed^Math.imul(y+y0,0x45d9f3b))>>>0;
        h=Math.imul(h^(h>>>16),0x45d9f3b)>>>0;
        for(let x=(h-x0)&31;x<image.width;x+=32){
          const i=(y*image.width+x)*4;
          if(d[i+3])d[i+(h%3)]^=1;
        }
      }
      return image;
    };
    const copy=(source:HTMLCanvasElement)=>{
      const {width,height}=source;
      if(!width||!height||width*height>4194304)return source;
      const canvas=document.createElement("canvas");
      canvas.width=width;canvas.height=height;
      const c=canvas.getContext("2d");
      if(!c)return source;
      c.drawImage(source,0,0);
      c.putImageData(c.getImageData(0,0,width,height),0,0);
      return canvas;
    };
    const proto=HTMLCanvasElement.prototype,{toDataURL,toBlob}=proto;
    proto.toDataURL=function(...args){return toDataURL.apply(copy(this),args)};
    proto.toBlob=function(...args){return toBlob.apply(copy(this),args)};
  }
  if(level!=="Maximum")return;
  if(window.AnalyserNode){
    const read=AnalyserNode.prototype.getFloatFrequencyData;
    AnalyserNode.prototype.getFloatFrequencyData=function(values){
      read.call(this,values);
      for(let i=seed%11;i<Math.min(this.frequencyBinCount,values.length);i+=11)
        if(Number.isFinite(values[i]))values[i]+=0.0001;
    };
  }
  if("queryLocalFonts" in window && Object.getOwnPropertyDescriptor(window,"queryLocalFonts")?.configurable)
    Object.defineProperty(window,"queryLocalFonts",{value:async()=>{throw new DOMException("Local fonts are restricted.","NotAllowedError")}});
}
