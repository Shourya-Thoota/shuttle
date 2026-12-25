import {it,expect} from "vitest";
import {backup,readBackup,restore} from "../src/backup";
import {defaults} from "../src/state";
it("round trips settings without history or account data",async()=>{
 const s={...defaults,theme:"dark",trusted:["example.com"],custom:[{host:"test.org",allow:false}],myFilters:"||ads.test^\nexample.com##.ad",history:["private"],lists:["cookies","region-de"],badge:false,signals:false};
 const zip=backup(s);
 expect(new TextDecoder().decode(zip)).not.toContain("private");
 const next=restore(defaults,await readBackup(new Blob([zip])));
 expect(next).toEqual({...s,history:[]});
 expect(()=>restore(s,{...next,custom:[{host:"*",allow:true}]})).toThrow();
 expect(()=>restore(defaults,{...next,myFilters:123})).toThrow();
 expect(restore(defaults,{...next,myFilters:undefined}).myFilters).toBe("");
 // A ZIP from 2.2 has the old switch and none of the new settings.
 const {lists:_,badge:_b,signals:_s,...old}=next;
 const before={...defaults,lists:["social"],badge:false};
 expect(restore(before,{...old,efficiency:true})).toMatchObject({lists:["social"],badge:false,signals:true});
 expect(restore(before,{...old,efficiency:true})).not.toHaveProperty("efficiency");
 expect(()=>restore(defaults,{...next,lists:"cookies"})).toThrow();
 zip[60]^=1;
 await expect(readBackup(new Blob([zip]))).rejects.toThrow();
});
