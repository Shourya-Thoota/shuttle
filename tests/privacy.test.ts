import {it,expect,vi} from "vitest";
import {siteSeed,options,install} from "../src/identity";
import {runInNewContext} from "node:vm";
import {readFileSync} from "node:fs";
import {setTimeout as delay} from "node:timers/promises";

it("isolates session seeds by site including private suffixes",async()=>{
 const seed=await siteSeed([1,2],"www.example.org");
 expect(await siteSeed([1,2],"example.org")).toBe(seed);
 expect(await siteSeed([1,3],"example.org")).not.toBe(seed);
 expect(await siteSeed([1],"a.github.io")).not.toBe(await siteSeed([1],"b.github.io"));
 expect(options({level:"other"}).level).toBe("Standard");
});
it("main world installer is self-contained and masks hardware without changing device overrides",()=>{
 for(const level of ["Standard","Advanced","Maximum"]){
  const nav=Object.create({get hardwareConcurrency(){return 16},platform:"Device Control"});
  runInNewContext("("+install.toString()+")("+JSON.stringify(level)+",123,'America/Toronto')",{navigator:nav,window:{}});
  expect(nav.hardwareConcurrency).toBe(4);expect(nav.platform).toBe("Device Control");
 }
});

function frame(){
 const window=Object.assign(new EventTarget(),{isSecureContext:true});
 const perm={state:"granted",onchange:null as null|(()=>void)};
 let calls=0,listener:Function,old:Function;
 class Geolocation {
   getCurrentPosition(ok:Function){calls++;if(perm.state==="prompt")perm.state="granted";ok({coords:{latitude:12}})}
   watchPosition(ok:Function){old=ok;return 11}
   clearWatch(){}
 }
 const geo=new Geolocation();
 const state:any={vpnGeoEnabled:true,vpnIntent:true,vpnGeoState:{node:"ca1",lat:43.6532,lon:-79.3832,until:Date.now()+30000}};
 const context:any={window,crypto,location:{hostname:"example.org"},addEventListener:window.addEventListener.bind(window),
  chrome:{storage:{local:{get:async()=>state},onChanged:{addListener:(f:Function)=>listener=f}}},
  CustomEvent,Geolocation,navigator:{geolocation:geo,permissions:{query:async()=>perm}},
  setTimeout:(f:Function,n:number)=>setTimeout(f,n).unref(),clearTimeout};
 for(const script of ["geo-main","geo-bridge"])runInNewContext(readFileSync("public/"+script+".js","utf8"),context);
 return {perm,geo:geo as any,calls:()=>calls,stale:()=>old({coords:{latitude:12}}),
  change:async(update:any)=>{Object.assign(state,update);listener({vpnGeoState:{}},"local");await delay(12)},
  get:(opts={})=>new Promise<any>(resolve=>(geo as any).getCurrentPosition(resolve,resolve,opts))};
}
it("Toronto, timeout, cache, switching, same-node corrections, denied and prompt permission",async()=>{
 const f=frame();
 expect((await f.get()).coords).toMatchObject({latitude:43.6532,longitude:-79.3832,accuracy:3000});
 expect((await f.get({timeout:0})).code).toBe(3);
 expect((await f.get({timeout:0,maximumAge:10000})).coords.latitude).toBe(43.6532);
 f.perm.state="denied";expect((await f.get()).code).toBe(1);expect(f.calls()).toBe(0);
 f.perm.state="prompt";expect((await f.get()).coords.latitude).toBe(43.6532);expect(f.calls()).toBe(1);
 const values:number[]=[];
 const id=f.geo.watchPosition((p:any)=>values.push(p.coords.latitude),(e:any)=>values.push(-e.code));
 await vi.waitFor(()=>expect(values.length).toBe(1));
 const update=(lat:number)=>f.change({vpnGeoState:{node:"us3",lat,lon:-77,until:Date.now()+30000}});
 await update(39);await vi.waitFor(()=>expect(values.at(-1)).toBe(39));
 await update(38);await vi.waitFor(()=>expect(values.at(-1)).toBe(38));
 f.perm.state="denied";f.perm.onchange?.();await vi.waitFor(()=>expect(values.at(-1)).toBe(-1));
 expect(values).toEqual([43.6532,39,38,-1]);
 f.geo.clearWatch(id);await update(37);expect(values.length).toBe(4);
});
it("no native fallback with invalid data, stale callbacks or missing VPN",async()=>{
 const f=frame();
 await f.change({vpnGeoEnabled:false});expect((await f.get()).coords.latitude).toBe(12);
 const values:number[]=[];
 f.geo.watchPosition((p:any)=>values.push(p.coords.latitude));
 await f.change({vpnGeoEnabled:true});await vi.waitFor(()=>expect(values.length).toBe(1));f.stale();expect(values).toEqual([43.6532]);
 await f.change({vpnIntent:false});expect((await f.get()).code).toBe(2);
 await f.change({vpnIntent:true,vpnGeoState:{node:"ca1",lat:99,lon:1,until:Date.now()+5000}});
 expect((await f.get()).code).toBe(2);expect(f.calls()).toBe(1);
});
