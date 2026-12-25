const trackingParams = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "fbclid",
  "fb_action_ids",
  "fb_action_types",
  "gclid",
  "gbraid",
  "wbraid",
  "dclid",
  "msclkid",
  "mc_eid",
  "yclid",
  "_hsenc",
  "_hsmi",
  "igshid",
  "s_cid",
  "oly_enc_id",
  "oly_anon_id",
  "vero_id",
  "mkt_tok",
  "li_fat_id", "rdt_cid", "epik", "sc_click_id", "sccid", "irclickid",
  "wickedid", "gad_source", "gad_campaignid", "gclsrc", "dclid",
  "pk_campaign", "pk_kwd", "mtm_campaign", "mtm_source", "mtm_medium",
  "vero_conv", "rb_clickid", "twclid", "ttclid", "mibextid", "fb_ref",
  "hsa_acc", "hsa_cam", "hsa_grp", "hsa_ad", "hsa_src", "hsa_tgt", "hsa_kw", "hsa_mt", "hsa_net", "hsa_ver",
]);

/** The same names for Chrome's own address cleaner, which needs each one in full. */
export const linkParams = [...new Set([...trackingParams, "ttclid", "twclid", "igsh", "mc_cid", "_gl", "srsltid",
  "utm_name", "utm_cid", "utm_reader", "utm_viz_id", "utm_pubreferrer", "utm_swu", "utm_social", "utm_brand", "utm_team",
  "mtm_keyword", "mtm_content", "mtm_cid", "mtm_group", "mtm_placement", "pk_source", "pk_medium", "pk_content", "pk_cid"])].sort();
/** Addresses with a signature or a sign-in code. Changing one of these breaks it. */
export const privateKeys = "signature sig token access_token x-amz-signature x-goog-signature policy oauth_signature code x-amz-credential x-goog-credential samlrequest samlresponse key-pair-id auth jwt".split(" ");

function destination(u: URL) {
  const { hostname: host, pathname: path, searchParams: q } = u;
  if (/^(www\.)?google\.(com|ca|de|fr|co\.uk|co\.in|com\.au|co\.jp)$/.test(host) && path === "/url")
    return q.get("url") || q.get("q");
  if (/^(www\.|m\.)?youtube\.com$/.test(host) && path === "/redirect") return q.get("q");
  if (/^(l|lm|www|m)\.facebook\.com$/.test(host) && path === "/l.php" ||
      host === "l.instagram.com" && path === "/") return q.get("u");
  if (host === "www.linkedin.com" && path === "/redir/redirect") return q.get("url");
  if (host === "www.reddit.com" && path === "/out" || host === "out.reddit.com" && path === "/") return q.get("url");
  if (host === "duckduckgo.com" && path === "/l/") return q.get("uddg");
  if (/^(www\.)?bing\.com$/.test(host) && path === "/ck/a") {
    const encoded = q.get("u");
    if (encoded?.startsWith("a1")) {
      try { return new TextDecoder().decode(Uint8Array.from(atob(encoded.slice(2).replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0))); } catch { return null; }
    }
  }
  if (host === "www.googleadservices.com" && path === "/pagead/aclk") return q.get("adurl");
  if (host === "away.vk.com" && path === "/away.php") return q.get("to");
  if (host === "steamcommunity.com" && path === "/linkfilter/") return q.get("url");
  if (host === "href.li" && u.search.startsWith("?https")) return u.search.slice(1);
  // Generic redirect wrappers: require redirect semantics, not merely an
  // arbitrary URL parameter (which may be a functional application input).
  const redirectPath = /(?:^|\/)(?:redirect(?:or|ion)?|redir|out|away|external|linkfilter|forward|go|click|track|jump|exit)(?:[/.]|$)/i.test(path);
  const explicit = /^(?:redirect_url|redirect_uri|redirect_to|redirecturl|destination_url|target_url|outbound_url|forward_url)$/i;
  const generic = /^(?:url|u|q|target|destination|dest|to|link|next|redirect|r|continue|adurl)$/i;
  const candidates = new Set<string>();
  for (const [key, input] of q) {
    if (!redirectPath || !(explicit.test(key) || generic.test(key))) continue;
    let target = input;
    for (let i=0;i<3 && !/^https?:\/\//i.test(target);i++) {
      try { const decoded = decodeURIComponent(target); if (decoded === target) break; target = decoded; } catch { break; }
    }
    if (!/^https?:\/\/[^/\\\s]/i.test(target) || /[\s\\]/.test(target)) continue;
    try {
      const parsed = new URL(target);
      if (!parsed.username && !parsed.password) candidates.add(target);
    } catch { /* invalid destination */ }
  }
  if (candidates.size === 1) return candidates.values().next().value ?? null;
  return null;
}

// Keep retained fields byte-for-byte, including repeated keys and escaped spaces.
export function cleanLink(raw: string, base?: string, counts?:number[]): string {
  if (!raw.includes("?") || raw.length > 32768 || raw.startsWith("#")) return raw;
  let value = raw;
  try {
    for (let depth = 0; depth < 12; depth++) {
      const u = new URL(value, base);
      if (!/^https?:$/.test(u.protocol) || u.username || u.password) return raw;
      if (Array.from(u.searchParams.keys()).some(k => privateKeys.includes(k.toLowerCase()))) return value;
      const target = destination(u);
      if (target) {
        if (!/^https?:\/\/[^/\\\s]/i.test(target) || /[\s\\]/.test(target)) return raw;
        if(counts)counts[3]++;
        value = target;
        continue;
      }
      const [body, ...hash] = value.split("#");
      const pos = body.indexOf("?");
      if (pos < 0) return value;
      const fields = body.slice(pos+1).split("&");
      const keep = fields.filter(field => {
        const key = decodeURIComponent(field.split("=")[0]).toLowerCase();
        return !trackingParams.has(key) && !/^(utm_.*|mtm_.*|pk_.*|ttclid|twclid|igsh|mc_cid|_gl|srsltid)$/.test(key)
          && !(key === "si" && /(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname));
      });
      if (keep.length === fields.length) return value;
      if(counts)counts[1]+=fields.length-keep.length;
      const path = body.slice(0,pos);
      return (path || (keep.length ? "" : u.origin + u.pathname)) + (keep.length ? "?"+keep.join("&") : "") + (hash.length ? "#"+hash.join("#") : "");
    }
  } catch { return raw; }
  return raw;
}

let batch=[0,0,0,0],pending=false;
export function countClean(raw:string,base?:string,resolved=false){
 const counts=[1,0,Number(resolved),0];
 const value=cleanLink(raw,base,counts);
 if((value!==raw||resolved)&&typeof chrome!=="undefined"&&chrome.runtime?.id){
   batch=batch.map((n,i)=>n+counts[i]);
   if(!pending){
     pending=true;
     setTimeout(()=>{
       const values=batch;batch=[0,0,0,0];pending=false;
       try{void chrome.runtime.sendMessage({type:"countLinks",values}).catch(()=>{})}catch{}
     },300);
   }
 }
 return value;
}
function clipboardURL(text: string) {
  // Preserve surrounding whitespace and prose; clean each explicit URL independently.
  return text.replace(/https?:\/\/[^\s<>"']+/gi, match => {
    const suffix = match.match(/[.,;!?]+$/)?.[0] || "";
    const url = suffix ? match.slice(0,-suffix.length) : match;
    return countClean(url) + suffix;
  });
}

export function watchLinks() {
  const original = new WeakMap<Element, [string,string]>();
  const selector = "a[href],area[href]";
  function update(a: Element) {
    const raw = a.getAttribute("href");
    if (!a.matches(selector) || !raw || original.get(a)?.[1] === raw) return;
    original.delete(a);
    if (!raw.includes("?") || a.hasAttribute("download")) return;
    const cleaned = countClean(raw,a.baseURI);
    if (raw !== cleaned) {
      original.set(a,[raw,cleaned]);
      a.setAttribute("href",cleaned);
    }
  }
  const queue = new Set<Node>();
  let job = 0;
  let walker: TreeWalker | undefined;
  function scan() {
    job = 0;
    for(let n=0;n<400;n++) {
      if (!walker) {
        const root = queue.values().next().value;
        if (!root) return;
        queue.delete(root);
        if (!root.isConnected) continue;
        walker = document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT);
      }
      const el = walker.currentNode;
      if (el instanceof Element && el.matches(selector)) update(el);
      if (!walker.nextNode()) walker = undefined;
    }
    job = requestIdleCallback(scan,{timeout:150});
  }
  function enqueue(node: Node) {
    // A queued document already covers every node in it.
    if (node.nodeType === Node.TEXT_NODE || queue.has(document)) return;
    queue.add(node);
    if (!job) job = requestIdleCallback(scan,{timeout:150});
  }
  const observer = new MutationObserver(records=>{
    for(const r of records) {
      if (r.type === "attributes") update(r.target as Element);
      else r.addedNodes.forEach(enqueue);
    }
  });
  observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:["href"]});
  enqueue(document);
  const controller = new AbortController();
  const options = {capture:true,signal:controller.signal};
  for (const type of ["pointerdown","mousedown","click","auxclick","contextmenu","dragstart","keydown","focusin"]) {
    window.addEventListener(type,e=>{
      const a = e.composedPath().find(x=>x instanceof Element && x.matches(selector));
      if (a instanceof Element) update(a);
    },options);
  }
  window.addEventListener("copy", e=>{
    if (!e.clipboardData || e.defaultPrevented) return;
    const el = e.composedPath()[0];
    if (el instanceof HTMLInputElement && el.type === "password") return;
    const text = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
      ? el.value.slice(el.selectionStart??0,el.selectionEnd??0) : String(getSelection()??"");
    const clean = clipboardURL(text);
    if (clean !== text) {
      e.clipboardData.setData("text/plain",clean);
      e.preventDefault();
    }
  },options);
  // Page copy handlers can supply their own clipboard payload. Inspect it after
  // target handlers have run, without reading the system clipboard.
  window.addEventListener("copy", e=>{
    if (!e.clipboardData) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    const clean = clipboardURL(text);
    if (clean !== text) {
      e.clipboardData.setData("text/plain",clean);
      e.preventDefault();
    }
  },{signal:controller.signal});
  window.addEventListener("paste", e=>{
    const el = e.composedPath()[0];
    if (!e.clipboardData || e.defaultPrevented || !(el instanceof HTMLElement)) return;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      if (el.readOnly || el.disabled || !["url","search","text","textarea"].includes(el.type)) return;
    } else if (!el.isContentEditable) return;
    const text = e.clipboardData.getData("text/plain");
    const clean = clipboardURL(text);
    if (clean !== text && document.execCommand("insertText",false,clean)) e.preventDefault();
  },options);
  return ()=>{
    controller.abort();
    observer.disconnect();
    cancelIdleCallback(job);
    document.querySelectorAll(selector).forEach(el=>{
      const saved = original.get(el);
      if (saved && el.getAttribute("href")===saved[1]) el.setAttribute("href",saved[0]);
    });
  };
}
