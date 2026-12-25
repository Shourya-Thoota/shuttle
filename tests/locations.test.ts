import {tier} from "../src/rules"
import {it,expect} from "vitest"
import {recommended,type VpnStatus} from "../src/vpnClient"
import {plan} from "../src/engine"
import {defaults,change} from "../src/state"
import {extractSyncableSettings} from "../src/sync"
import {restore} from "../src/backup"
const state={usage:{plan:"free"},locations:[{id:"us1",premium:true,available:true,utilization:.2,headroom:.9},{id:"us2",available:false},{id:"us3",premium:false,available:true,utilization:.8,headroom:.2}]} as VpnStatus
it("free Smart Connect never spends a pack on a premium server",()=>{
 expect(recommended(state,{us1:3,us3:800})).toBe("us3")
 expect(recommended(state,{},"us3")).toBeUndefined()
})
it("paid Smart Connect respects measured load, latency, exclusions and availability",()=>{
 const paid={...state,usage:{...state.usage,plan:"standard"}}
 expect(recommended(paid,{us1:55,us2:3,us3:34})).toBe("us1")
 expect(recommended(paid,{us1:550,us3:34})).toBe("us3")
 expect(recommended(paid,{},"us1")).toBe("us3")
})
it("Auto ranks new countries by measured latency, availability, load and data eligibility",()=>{
 const free={...state,locations:[{id:"fr9",city:"Paris",latency:60,premium:false,available:true},{id:"gb17",city:"London",latency:20,premium:false,available:true},{id:"ch7",city:"Geneva",available:true,latency:1,packOnly:true}]};
 expect(recommended(free,{})).toBe("gb17");
 expect(recommended(free,{gb17:170})).toBe("fr9");
 expect(recommended({...free,locations:free.locations.map(n=>({...n,locked:true}))},{})).toBeUndefined();
})
const off=change({...defaults,analysis:true},{kind:"websiteRule",host:"News.Example.org",value:{level:"Off",analysis:true,trackers:true}})
it("ad exception preserves tracking, harmful protection and custom policies",()=>{
 const r=plan(off)
 expect(r.enabled).toContain("trackers")
 expect(r.enabled).toContain("malvertising")
 // One allow rule covers this site only. It beats ads and stays below trackers.
 const siteOff=r.dynamic.find(x=>x.id===51000)!
 expect(siteOff.action.type).toBe("allow")
 expect(siteOff.condition.topDomains).toEqual(["news.example.org"])
 expect(siteOff.priority).toBeGreaterThan(tier.adsStandIn)
 expect(siteOff.priority).toBeLessThan(tier.trackers)
 expect(tier.malvertising).toBeGreaterThan(tier.siteTrackersOff)
 expect(r.dynamic.filter(x=>x.id>=61000&&x.id<62000).every(x=>x.condition.excludedTopDomains?.includes("news.example.org"))).toBe(true)
 expect(r.dynamic.length).toBeLessThan(300)
 expect(restore(defaults,extractSyncableSettings(off)).websiteRules).toEqual(off.websiteRules)
 expect(()=>change(off,{kind:"websiteRule",host:"example.org",value:off.websiteRules["news.example.org"]})).toThrow()
})
it("short exceptions expire and never sync",()=>{
 const s=change(defaults,{kind:"relax",host:"news.example.org",value:true})
 expect(plan(s).dynamic.find(x=>x.id===51000)?.condition.topDomains).toEqual(["news.example.org"])
 expect(extractSyncableSettings(s)).not.toHaveProperty("relaxed")
 expect(plan({...s,relaxed:{"news.example.org":1}}).dynamic.some(x=>x.id===51000)).toBe(false)
})
