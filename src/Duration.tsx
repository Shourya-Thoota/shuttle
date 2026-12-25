import React,{useEffect,useState} from "react";
export function PauseDialog({vpn,ads,close,save,busy}:{vpn?:boolean;ads:boolean;close:()=>void;save:(n:number)=>void;busy:boolean}){
 const ref=React.useRef<HTMLDialogElement>(null);
 const [custom,show]=useState(false),[amount,set]=useState(""),[factor,unit]=useState(1);
 const mins=Number(amount)*factor,valid=/^[0-9]+$/.test(amount)&&mins>=1&&mins<=525600;
 useEffect(()=>{const dialog=ref.current!;dialog.showModal();return()=>dialog.close()},[]);
 return <dialog className="pauseModal" aria-labelledby="pauseTitle" ref={ref} onCancel={close}>
 <h2 id="pauseTitle">{vpn?"Pause VPN":ads?"Pause Ad Block":"Pause browsing protection"}</h2>
 <p>{vpn?"Browser traffic will use your ordinary network during this pause. Ad Block stays unchanged.":<>{ads?"Tracker and harmful-site settings stay as they are.":"Ad, tracker and harmful-site filters will pause."} VPN settings stay unchanged.</>}</p>
 <fieldset disabled={busy}><div className="choiceTiles">{[5,15,30,60,1440].map(n=><button key={n} onClick={()=>save(n)}>{n<60?n+" min":n===60?"1 hour":"24 hours"}</button>)}
 <button aria-pressed={custom} onClick={()=>show(!custom)}>Custom duration</button></div>
 {custom&&<form onSubmit={e=>{e.preventDefault();if(valid)save(mins)}}><div className="choiceTiles">
 <input aria-label="Duration" type="number" step="1" required min={1} max={525600/factor} value={amount} onChange={e=>set(e.target.value)} autoFocus/>
 {[1,60].map(f=><button type="button" key={f} aria-pressed={factor===f} onClick={()=>unit(f)}>{f===1?"Minutes":"Hours"}</button>)}</div>
 <small>Enter a whole number from 1 to {525600/factor}.</small><button className="applyTime" disabled={!valid}>Pause for {mins||0} min</button></form>}
 <div className="choiceTiles"><button onClick={()=>save(0)}>Indefinitely</button><button onClick={close}>Cancel</button></div></fieldset></dialog>
}
export function Remaining({end}:{end:number}){
 const [now,tick]=useState(Date.now);
 useEffect(()=>{if(end<=0)return;const id=setInterval(()=>tick(Date.now()),1000);return()=>clearInterval(id)},[end]);
 const sec=Math.max(0,Math.ceil((end-now)/1000));
 return <span>{end<=0?"Paused indefinitely":Math.floor(sec/60)+"m "+String(sec%60).padStart(2,"0")+"s left"}</span>
}
