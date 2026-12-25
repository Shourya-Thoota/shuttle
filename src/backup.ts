import {isAnalysisLevel} from "./analysisLevel";
import {categories} from "./rules";
import {defaults, hostname,validateSites,presetIds, type Settings} from "./state";
import {MAX_FILTER_TEXT} from "./filters";
import {extraIds} from "./lists";
import {extractSyncableSettings} from "./sync";

const encode = (s:string) => new TextEncoder().encode(s);
const name = encode("shuttle-settings.json");
const limit = 2_000_000;
function crc(data:Uint8Array) {
  let c = -1;
  for (const byte of data) {
    c ^= byte;
    for(let n=0;n<8;n++) c = (c>>>1) ^ ((c&1) ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
}
// One stored ZIP entry. A fixed format lets us validate without extracting files.
function archive(data:Uint8Array) {
  if(data.length>limit) throw Error("Settings exceed 2 MB.");
  const central=30+name.length+data.length, end=central+46+name.length;
  const bytes=new Uint8Array(end+22), view=new DataView(bytes.buffer);
  const short=(p:number,v:number)=>view.setUint16(p,v,true);
  const long=(p:number,v:number)=>view.setUint32(p,v,true);
  long(0,0x04034b50); short(4,20); short(12,33); long(14,crc(data));
  long(18,data.length); long(22,data.length); short(26,name.length);
  bytes.set(name,30); bytes.set(data,30+name.length);
  long(central,0x02014b50); short(central+4,20);
  bytes.set(bytes.subarray(4,30),central+6); bytes.set(name,central+46);
  long(end,0x06054b50); short(end+8,1); short(end+10,1);
  long(end+12,end-central); long(end+16,central);
  return bytes;
}
export function backup(s:Settings) {
  return archive(encode(JSON.stringify({format:1,settings:extractSyncableSettings(s)},null,2)));
}
export function restore(s:Settings, input:unknown) {
  const bad=()=>{throw Error("Invalid Shuttle settings. Choose an original Shuttle ZIP.")};
  if(!input || typeof input!=="object") return bad();
  const values=input as Record<string,unknown>;
  const clean:Omit<ReturnType<typeof extractSyncableSettings>,"signals"|"badge">&{signals?:boolean;badge?:boolean}=extractSyncableSettings(defaults);
  for(const key of Object.keys(clean) as (keyof typeof clean)[]) {
    const value=values[key];
    if(key==="efficiency")continue; // Only versions before 2.3 read it.
    if(value===undefined&&(key==="signals"||key==="badge")){delete clean[key];continue}
    if(typeof clean[key]==="boolean") {
      if(typeof value!=="boolean") return bad();
      Object.assign(clean,{[key]:value});
    }
  }
  if(values.websiteRules!==undefined)clean.websiteRules=validateSites(values.websiteRules)
  if(values.lists===undefined)delete (clean as Partial<Settings>).lists;
  else{
    if(!Array.isArray(values.lists)||values.lists.some(x=>typeof x!=="string"||x.length>40))return bad();
    clean.lists=extraIds.filter(x=>(values.lists as string[]).includes(x));
  }
  if(values.disabledPresets!==undefined){
    if(!Array.isArray(values.disabledPresets)||values.disabledPresets.length>7||values.disabledPresets.some(x=>!presetIds.includes(x)))return bad()
    clean.disabledPresets=values.disabledPresets
  }
  if (values.analysisLevel !== undefined) {
    if (!isAnalysisLevel(values.analysisLevel)) return bad();
    clean.analysisLevel = values.analysisLevel;
  }
  if(typeof values.theme!=="string" || !["light","dark","system"].includes(values.theme) ||
     typeof values.accent!=="string" || !/^#[0-9a-f]{6}$/i.test(values.accent)) return bad();
  clean.theme=values.theme; clean.accent=values.accent;
  for(const k of ["trusted","blockedSites","unblockedSites","categories"] as const){
    const list=values[k];
    if(!Array.isArray(list)||list.length>1000||new Set(list).size!==list.length) return bad();
    clean[k]=list.map(v=>typeof v==="string" && (k==="categories"?categories.includes(v):hostname(v)===v)?v:bad());
  }
  if (values.myFilters !== undefined) {
    if (typeof values.myFilters !== "string" || values.myFilters.length > MAX_FILTER_TEXT) return bad();
    clean.myFilters = values.myFilters.replace(/\r\n/g, "\n");
  }
  const rules=values.custom;
  if(!Array.isArray(rules)||rules.length+clean.trusted.length>1000 ||
     clean.blockedSites.length+clean.unblockedSites.length>1000 ||
     clean.blockedSites.some(h=>clean.unblockedSites.includes(h))) return bad();
  clean.custom=rules.map(r=>r && typeof r.host==="string" && hostname(r.host)===r.host && typeof r.allow==="boolean"
    ? {host:r.host,allow:r.allow}:bad());
  if(new Set(clean.custom.map(r=>r.host)).size!==rules.length) return bad();
  if(values.adLevel!==undefined&&!["Low","Medium","High"].includes(String(values.adLevel)))return bad();
  clean.adLevel=(values.adLevel as Settings["adLevel"])??(clean.categories.includes("annoyances")?"High":clean.categories.includes("cosmetic")?"Medium":"Low");
  const {efficiency:_,...kept}=clean;
  return {...s,...kept};
}
export async function readBackup(file:Blob) {
  if(file.size>limit+200) throw Error("Choose a Shuttle ZIP under 2 MB.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  const data=bytes.slice(30+name.length,bytes.length-68-name.length);
  const check=archive(data);
  if(bytes.length!==check.length || check.some((v,i)=>bytes[i]!==v)) throw Error("Damaged or unsupported ZIP. Use a ZIP exported by Shuttle.");
  const parsed=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(data));
  if(parsed?.format!==1) throw Error("Unsupported backup version.");
  return extractSyncableSettings(restore(defaults,parsed.settings));
}
