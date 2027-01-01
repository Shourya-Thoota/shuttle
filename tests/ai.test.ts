import {describe,it,expect} from "vitest";
import {change,defaults,effective} from "../src/state";
import {siteLevel,siteFilters,searchRoom,searchUI} from "../src/page";
import {bucketKey} from "../src/buckets";

describe("AI add-ons independence",()=>{
 for(const level of ["Off","Low","Medium","High"] as const)
 for(const ai of [false,true]) it(level+" · AI add-ons "+ai,()=>{
   const host="www.google.com";
   const s=change(change(defaults,level==="Off"?{kind:"group",value:false,name:"ads"}:{kind:"adLevel",value:level}),{kind:"list",name:"ai",value:ai});
   const mode=siteLevel(s,host);
   expect(mode.on).toBe(level!=="Off");
   expect(s.lists.includes("ai")).toBe(ai);
   const data={[bucketKey(host,"ai:")]:{[host]:"#answer"},[bucketKey(host,"cookie:")]:{[host]:"#notice"}};
   expect(siteFilters(data,host,mode.extra,"/search",false,mode.on&&level!=="Low",s.lists.includes("ai")).hide).toEqual(ai?["#answer"]:[]);
   expect(effective({...s,adPause:-1}).lists.includes("ai")).toBe(ai);
 });
 it("hides Google's AI sidebar and gives back its room, on Google only",()=>{
   expect(searchUI("www.google.com")).toContain('[data-lhsb]');
   expect(searchRoom("www.google.com")).toHaveLength(3);
   for(const host of ["www.bing.com","duckduckgo.com","mail.google.com"]) expect(searchRoom(host)).toEqual([]);
 });
 it("search shortcuts stay scoped to provider surfaces",()=>{
   for(const host of ["www.google.co.uk","www.google.de","bing.com","duckduckgo.com","search.brave.com"])
     expect(searchUI(host).length).toBeGreaterThan(0);
   for(const host of ["google.example.com","google.com.example.org","mail.google.com","bing.com.example.org"])
     expect(searchUI(host)).toEqual([]);
 });
});
