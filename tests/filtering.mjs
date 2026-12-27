// Prove the blocking engine in an installed extension against a local web server.
// SHUTTLE_EXTENSION_DIR and CHROMIUM_PATH select the build and the browser.
import { waitUntil } from "./wait.mjs";
import { chromium } from "playwright";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const ext = path.resolve(process.env.SHUTTLE_EXTENSION_DIR || "dist");
const hits = new Set();
const pages = {
  "/": `<!doctype html><title>Page</title><main id="story">Article</main>
    <div class="ad-leaderboard-top" id="late"></div><div id="ad_banner_top_x">x</div>`,
  "/generic": `<!doctype html><title>Generic</title><main id="story">Article text</main>
    <div class="AdBox160" id="g1">ad</div><div id="AdBillboard">ad</div>
    <a id="g3" href="https://ad.doubleclick.net/click">ad</a><p class="keep-me" id="ok">Keep</p>`,
  "/frame": `<!doctype html><body><div class="AdBox160" id="in">ad</div><p id="ok">Keep</p></body>`,
  "/frames": `<!doctype html><main>Host</main><iframe id="same" src="/frame"></iframe>
    <iframe id="cross" src="http://frames.test:PORT/frame"></iframe>
    <iframe id="doc" srcdoc='<div class="AdBox160" id="in">ad</div><p id="ok">Keep</p>'></iframe>
    <iframe id="blocked" width="300" height="250" src="http://ad.doubleclick.net:PORT/x"></iframe>`,
  "/hostile": `<!doctype html><main>Host</main><div class="AdBox160" id="g1" style="display:block!important">ad</div>
    <div id="shadow"></div><script>
    const root=document.querySelector("#shadow").attachShadow({mode:"open"});root.innerHTML='<div class="AdBox160" id="deep">ad</div>';
    addEventListener("load",()=>setTimeout(()=>{document.adoptedStyleSheets=[]; window.wiped=true},400))</script>`,
  "/gpt": `<!doctype html><main>Host</main><div id="slot"></div><script>
    window.googletag={cmd:[]};window.log=[];
    googletag.cmd.push(()=>{googletag.defineSlot("/1/a",[300,250],"slot").addService(googletag.pubads());
      googletag.pubads().refresh();googletag.enableServices();googletag.display("slot");log.push("gpt")});</script>
    <script src="https://securepubads.g.doubleclick.net/tag/js/gpt.js"></script>
    <script>window.dataLayer=[];dataLayer.push({event:"click",eventCallback:()=>log.push("gtm")})</script>
    <script src="https://www.googletagmanager.com/gtm.js?id=GTM-1"></script>`,
};
Object.assign(pages, {
  "/steps": `<!doctype html><title>Steps</title><main id="story">Article</main>
    <div id="s1"><span>Sponsored by Acme</span></div><div id="s2"><span>Our story</span></div>
    <section id="s3"><p><b class="tag-ad">x</b></p></section><div id="s4" style="height:90px">tall</div>`,
  "/opener": `<!doctype html><title>Opener</title><button id="ad">a</button><button id="ok">b</button><button id="slow">c</button><button id="under">d</button><button id="third">e</button>
    <script>const port=":PORT";
    ad.onclick=()=>window.last=open("http://0i0i0i0.com"+port+"/x");ok.onclick=()=>window.last=open("http://shop.test"+port+"/");third.onclick=()=>window.last=open("http://ads.co.uk"+port+"/x");
    slow.onclick=()=>{const w=open("about:blank");setTimeout(()=>w.location="http://0i0i0i0.com"+port+"/x",300)};
    under.onclick=()=>{open("http://shop.test"+port+"/");location="http://0i0i0i0.com"+port+"/x"};</script>`,
  "/captcha": `<!doctype html><title>Captcha</title><main>Host</main><script>window.$=()=>({html:(x)=>{window.said=x},on(){}})</script><script>({});</script>`,
  "/images": `<!doctype html><title>Images</title><main>Host</main><img id="ad" width="300" height="250" src="http://ad.doubleclick.net:PORT/a.png">
    <img id="own" width="300" height="250" src="http://news.test:PORT/missing">`,
  "/closed": `<!doctype html><title>Closed</title><main>Host</main><x-box></x-box><script>
    customElements.define("x-box",class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:"closed"});r.innerHTML='<div class="AdBox160">ad</div><p>Keep</p>';window.inside=r}})</script>`,
  "/consent": `<!doctype html><title>Consent</title><main>Host</main><div id="onetrust-consent-sdk">We use cookies</div><div id="ACCETTA_COOKIES">Cookies</div>`,
  "/ima": `<!doctype html><title>Video</title><div id="c"></div><video id="v"></video><script>window.log=[]</script>
    <script src="https://imasdk.googleapis.com/js/sdkloader/ima3.js"></script><script>
    const d=new google.ima.AdDisplayContainer(c,v);d.initialize();const l=new google.ima.AdsLoader(d);
    l.addEventListener(google.ima.AdErrorEvent.Type.AD_ERROR,()=>log.push("content"));l.addEventListener(google.ima.AdsManagerLoadedEvent.Type.ADS_MANAGER_LOADED,(e)=>{const m=e.getAdsManager(v);
      m.addEventListener(google.ima.AdEvent.Type.CONTENT_RESUME_REQUESTED,()=>log.push("content"));m.init(1,1,"normal");m.start()});
    const r=new google.ima.AdsRequest();r.adTagUrl="https://pubads.g.doubleclick.net/x";l.requestAds(r)</script>`,
  "/site": `<!doctype html><title>Site</title><main>Host</main><script>window.own=1</script><script src="/own.js"></script>
    <script src="http://cdn.test:PORT/lib.js"></script><iframe id="f" src="http://embed.test:PORT/"></iframe>`,
});
// YouTube reads its ad schedule from the page, from fetch, and from XMLHttpRequest.
const schedule = { adPlacements: [{ adPlacementRenderer: { config: { kind: "AD_PLACEMENT_KIND_START" }, renderer: { x: "A" } } }], playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }], adSlots: [{ adSlotRenderer: { a: "B" } }], adBreakHeartbeatParams: "Q0FB" };
const video = { responseContext: {}, playabilityStatus: { status: "OK" }, streamingData: { formats: [{ itag: 18 }] }, ...schedule, videoDetails: { videoId: "abc", title: "Song" } };
const reel = (isAd) => ({ command: { reelWatchEndpoint: { videoId: isAd ? "ad" : "short", ...(isAd ? { adClientParams: { isAd: true } } : {}) } } });
Object.assign(pages, {
  "/watch": `<!doctype html><title>Watch</title><script>window.ytcfg={data_:{INNERTUBE_CONTEXT:{client:{clientName:"WEB",userAgent:navigator.userAgent}}}};</script>
    <script>var ytInitialPlayerResponse = ${JSON.stringify(video)};</script>
    <ytd-app><div id="movie_player" class="html5-video-player">Video</div>
    <ytd-rich-item-renderer id="feed-ad"><div id="content"><ytd-ad-slot-renderer>Sponsored</ytd-ad-slot-renderer></div></ytd-rich-item-renderer>
    <ytd-rich-item-renderer id="feed-video"><div id="content">Video</div></ytd-rich-item-renderer>
    <div class="ytd-two-column-browse-results-renderer"><ytd-rich-grid-renderer><div id="masthead-ad" class="ytd-rich-grid-renderer">Masthead</div></ytd-rich-grid-renderer></div></ytd-app>`,
  "/msn": `<!doctype html><title>MSN</title><main>News</main><cs-article-card id="story">Story</cs-article-card><cs-native-ad-card id="native">Ad</cs-native-ad-card>
    <div id="stripe"><div><span data-aop="stripe.sponsored.navigation_stripenavigation">Sponsored</span></div></div>
    <div class="me-stripe-tile-content" id="mail"><a href="https://mail.test/" data-t="n:meStripe.mail">Mail</a></div>
    <div class="me-stripe-tile-content" id="shop"><a href="https://shop.test/x" data-t="n:LeadGen.Shop">Shop</a></div>
    <div class="me-stripe-tile-content" id="films"><a href="https://films.test/x" data-t="n:meStripe.Films">Films<div class="me-stripe-title-subtitle">ad</div></a></div><msft-feed id="feed"></msft-feed><script>
    const root=document.querySelector("#feed").attachShadow({mode:"open"});
    root.innerHTML='<msft-content-card id="card" data-t="Story">Story</msft-content-card><msft-content-card id="ad1" data-t="n:NativeAd">Ad</msft-content-card>';
    setTimeout(()=>{const inner=document.createElement("cs-feed-layout");root.append(inner);const deep=inner.attachShadow({mode:"open"});
      deep.innerHTML='<cs-native-ad-card id="ad2">Ad</cs-native-ad-card><div class="ad-banner-wrapper" id="ad3">Ad</div><cs-article-card id="card2">Story</cs-article-card>';window.deep=deep},300)</script>`,
  "/scam": "<!doctype html><title>Scam page</title><main>Give us money</main>",
});
const files = {
  "/youtubei/v1/player": JSON.stringify(video), "/youtubei/v1/get_watch": JSON.stringify([{ playerResponse: video }]), "/playlist": JSON.stringify({ playerResponse: video }),
  "/youtubei/v1/reel/reel_watch_sequence": JSON.stringify({ entries: [reel(false), reel(true), reel(false)] }),
  "/mestripewc/default/config": JSON.stringify({ properties: { tiles: [{ name: "Mail" }, { name: "Shop", isAd: true }] } }),
  "/own.js": "window.ownFile=1", "/lib.js": "window.lib=1",
  "/my-list.txt": "! Title: Team list\n||blocked-by-list.test^\nnews.test##.from-list\n##.everywhere-from-list\nnews.test##+js(set, evil, true)\n",
  "/hosts.txt": "# hosts\n127.0.0.1 localhost\n0.0.0.0 hosts-file.test\n",
};
const revision = "f".repeat(40);
const pinned = JSON.parse(fs.readFileSync("filters/lists.json", "utf8")).lists;
/** Serve the packaged lists as if they came from the list server, with a few changes. */
function listPart(name) {
  for (const id of ["easylist", "easyprivacy", "ublock", "ublock-privacy", "badware"]) {
    const parts = Object.keys(pinned[id].parts);
    if (!parts.includes(name)) continue;
    if (name !== parts[0]) return "! empty\n";
    const text = fs.readFileSync("filters/" + (id.startsWith("easy") ? "" : "ublock/") + id + ".txt", "utf8");
    if (id === "badware") return text + "\n||brand-new-scam.test^$document\n";
    return id === "easylist" ? text.replaceAll(/^\|\|0i0i0i0\.com\^.*\n/gm, "").replaceAll(/^\|\|adnxs\.com\^.*\n/gm, "") + "||brand-new-ads.test^\nnews.test##.brand-new-box\n##.fresh-generic-box\n" : text;
  }
}
const headers = [];
const answer = (req, res) => {
  const url = req.url.split("?")[0], host = req.headers.host.split(":")[0];
  hits.add(host + url);
  headers.push([host + req.url, req.headers]);
  if (files[url]) return res.setHeader("Access-Control-Allow-Origin", "*"), res.setHeader("Content-Type", url.endsWith(".js") ? "text/javascript" : "text/plain"), res.end(files[url]);
  if (host === "api.github.com") return res.end(revision);
  if (host === "raw.githubusercontent.com") {
    const text = listPart(url.split("/" + revision + "/")[1]);
    if (!text) res.statusCode = 404;
    return res.end(text || "missing");
  }
  if (url === "/missing") return (res.statusCode = 404), res.end();
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  if (pages[url]) res.setHeader("Content-Type", "text/html");
  res.end(pages[url]?.replaceAll("PORT", server.address().port) || "reachable");
};
// Chrome forces HTTPS for Google hosts, so those fixtures need a TLS server.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "shuttle-filtering-"));
const [key, cert] = ["key", "crt"].map((x) => path.join(temp, "test." + x));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=fixture.test", "-days", "1", "-keyout", key, "-out", cert], { stdio: "ignore" });
const server = http.createServer(answer);
const secure = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, answer);
for (const s of [server, secure]) await new Promise((r) => s.listen(0, "127.0.0.1", r));
const at = (host, url = "/") => "http://" + host + ":" + server.address().port + url;
const tls = (host, url = "/") => "https://" + host + ":" + secure.address().port + url;

const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  ignoreDefaultArgs: ["--disable-extensions"],
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: process.env.HEADLESS !== "0",
  args: [
    "--disable-extensions-except=" + ext, "--load-extension=" + ext, "--no-sandbox", "--no-proxy-server",
    "--host-resolver-rules=" + ["securepubads.g.doubleclick.net", "www.googletagmanager.com", "imasdk.googleapis.com", "api.github.com", "raw.githubusercontent.com"]
      .map((x) => "MAP " + x + ":443 127.0.0.1:" + secure.address().port).join(", ") + ", MAP * 127.0.0.1", "--ignore-certificate-errors",
  ],
});
let failed = 0, turn = 0, reset = async () => {};
// PART=1/3 runs one third of the checks, so several browsers can share the work.
const [part, parts] = (process.env.PART || "1/1").split("/").map(Number);
const check = async (name, work) => {
  if (turn++ % parts !== part - 1 || (process.env.ONLY && !name.includes(process.env.ONLY))) return;
  try {
    // Checks share one browser but not their settings.
    await reset();
    await work();
    console.log("PASS " + name);
  } catch (error) {
    failed++;
    const line = /filtering\.mjs:(\d+)/.exec(error.stack || "")?.[1];
    console.log("FAIL " + name + " (line " + line + ")\n  " + String(error.message).split("\n").filter(Boolean).slice(0, 12).join("\n  "));
  }
};
try {
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker", { timeout: 60000 }));
  const dash = await ctx.newPage();
  await dash.goto(new URL("dashboard.html", worker.url()).href);
  await waitUntil(dash, async () => (await chrome.storage.local.get("hideBuild")).hideBuild && (await chrome.storage.local.get("cosmetic")).cosmetic);
  const send = (message) =>
    dash.evaluate(async (m) => {
      const r = await chrome.runtime.sendMessage(m);
      if (r?.error) throw Error(r.error);
    }, message);
  reset = () => send({ kind: "reset" });
  const page = await ctx.newPage();
  const open = async (host, url = "/") => {
    await page.goto(url.startsWith("https:") ? url : at(host, url));
    await page.waitForTimeout(500);
  };
  // Count a request as blocked only when Chrome says an extension blocked it, or when a
  // packaged file answered it and the server saw nothing.
  const failures = new Map();
  page.on("requestfailed", (r) => failures.set(r.url(), r.failure()?.errorText));
  const reach = async (url) => {
    failures.delete(url);
    const seen = new URL(url).hostname + new URL(url).pathname;
    hits.delete(seen);
    const ok = await page.evaluate(async (u) => {
      try { await fetch(u, { cache: "no-store", mode: "no-cors" }); return true; } catch { return false; }
    }, url);
    if (ok) return hits.has(seen);
    await page.waitForTimeout(30);
    assert.match(failures.get(url) || "no error", /BLOCKED_BY_CLIENT/, url);
    return false;
  };
  const shown = (selector, target = page) =>
    target.evaluate((s) => !!document.querySelector(s)?.getClientRects().length, selector);

  await check("Chrome accepts every shipped rule and leaves room for updates", async () => {
    const got = await dash.evaluate(async () => {
      const lists = chrome.runtime.getManifest().declarative_net_request.rule_resources;
      const all = await Promise.all(lists.map(async (r) => ({ on: r.enabled, rules: await (await fetch(r.path)).json() })));
      const every = all.flatMap((x) => x.rules), rules = all.filter((x) => x.on).flatMap((x) => x.rules);
      const regex = every.map((r) => r.condition.regexFilter).filter(Boolean);
      const support = await Promise.all(regex.map((r) => chrome.declarativeNetRequest.isRegexSupported({ regex: r })));
      return {
        total: rules.length, optional: every.length - rules.length,
        enabled: (await chrome.declarativeNetRequest.getEnabledRulesets()).sort(),
        bad: regex.filter((_, i) => !support[i].isSupported),
        room: await chrome.declarativeNetRequest.getAvailableStaticRuleCount(),
        limit: chrome.declarativeNetRequest.GUARANTEED_MINIMUM_STATIC_RULES,
      };
    });
    assert.deepEqual(got.bad, []);
    assert.deepEqual(got.enabled, ["ads", "compatibility", "harmful", "malvertising", "strict", "trackers"]);
    assert(got.total < got.limit, got.total + " rules");
    assert(got.room > 0);
    console.log("  " + got.total + " static rules in use, " + got.optional + " in optional lists");
  });
  await check("A replacement script in plain text survives the other filters of its site", async () => {
    await open("zefoy.com", "/captcha");
    const said = await page.evaluate(() => { window.imgOnError?.(); return window.said; });
    assert.match(String(said), /^<div style="color:#dc3545".*Please refresh the page/);
  });

  await check("Exceptions open only the address they name", async () => {
    const got = await dash.evaluate(async () => {
      const test = (url, type = "xmlhttprequest", initiator = "https://news.test") =>
        chrome.declarativeNetRequest.testMatchOutcome({ url, initiator, type }).then((r) => {
          const rule = r.matchedRules.find((x) => x.rulesetId !== "_dynamic");
          return !rule || rule.rulesetId === "compatibility" ? "open" : "block";
        });
      return Promise.all([
        test("https://bea4.v.fwmrm.net/?1"),
        test("https://bea4.v.fwmrm.net/ad/g/1?nw=1"),
        test("https://bea4.v.fwmrm.net/ad/l/1", "image"),
        test("https://bea4.v.fwmrm.net/ad/g/1", "script"),
      ]);
    });
    assert.deepEqual(got, ["open", "block", "block", "block"]);
  });
  await check("No shipped page filter can break the filters next to it", async () => {
    // hide.js adds a whole set in one step, so every selector must close what it opens.
    const got = await dash.evaluate(async () => {
      const ids = ["core", ...chrome.runtime.getManifest().declarative_net_request.rule_resources.map((x) => x.id).filter((x) => x.startsWith("list-")).map((x) => x.slice(5))];
      const buckets = await Promise.all(ids.map(async (id) => (await fetch("rules/pages-" + id + ".json")).json()));
      const hide = await (await fetch("hide.js")).text();
      const lines = buckets.flatMap((b) => [...Object.values(b.sites), ...b.wide.map((x) => x[2])]).flatMap((x) => x.split("\n")).filter((x) => !"@?!$".includes(x[0]));
      const sheet = new CSSStyleSheet(), broken = [], unread = [];
      for (const line of new Set(lines)) {
        sheet.replaceSync(line + "{display:none!important}\n#probe{color:red}");
        if (sheet.cssRules[sheet.cssRules.length - 1]?.selectorText !== "#probe") broken.push(line);
        else if (sheet.cssRules.length !== 2) unread.push(line);
      }
      return { count: new Set(lines).size, broken, unread, size: hide.length };
    });
    console.log("  " + got.count + " different page filters, " + got.unread.length + " that Chrome cannot read", got.unread.slice(0, 5));
    assert.deepEqual(got.broken, []);
    assert(got.unread.length < 25, got.unread.join("\n"));
  });
  await check("Network rules block hosts, URL patterns, disguised trackers and sockets", async () => {
    await open("news.test");
    for (const url of [at("ad.doubleclick.net", "/x"), at("sub.adnxs.com", "/x"), at("cdn.test", "/ads/acctid=5"), at("smetrics.ralphlauren.com", "/x"), tls("www.google-analytics.com", "/collect")])
      assert.equal(await reach(url), false, url);
    for (const url of [at("cdn.test", "/app.js"), at("news.test", "/api/story"), at("images.test", "/uploads/header.png")])
      assert.equal(await reach(url), true, url);
  });
  await check("Generic hiding covers classes, ids and links, and keeps content", async () => {
    await open("news.test", "/generic");
    for (const s of ["#g1", "#AdBillboard", "#g3"]) assert.equal(await shown(s), false, s);
    for (const s of ["#ok", "#story"]) assert.equal(await shown(s), true, s);
  });
  await check("Late elements hide before the browser paints them", async () => {
    await open("news.test", "/generic");
    const painted = await page.evaluate(async () => {
      let seen = 0;
      for (let i = 0; i < 20; i++) {
        const el = document.createElement("div");
        el.className = "AdBox160";
        el.textContent = "ad";
        document.body.append(el);
        await new Promise((r) => requestAnimationFrame(r));
        if (el.getClientRects().length) seen++;
      }
      return seen;
    });
    assert.equal(painted, 0);
    await page.evaluate(() => { document.querySelector("#ok").className = "AdBox160"; });
    await page.waitForTimeout(150);
    assert.equal(await shown("#ok"), false, "A class added later must count");
  });
  await check("Frames of every kind are filtered and a blocked frame closes", async () => {
    await open("news.test", "/frames");
    await page.waitForTimeout(700);
    for (const id of ["same", "cross", "doc"]) {
      const frame = await (await page.$("#" + id)).contentFrame();
      assert.equal(await shown("#in", frame), false, id);
      assert.equal(await shown("#ok", frame), true, id);
    }
    assert.equal(await shown("#blocked"), false);
  });
  await check("A page cannot undo hiding with inline styles or by removing style sheets", async () => {
    await open("news.test", "/hostile");
    await page.waitForFunction(() => window.wiped);
    await page.waitForTimeout(200);
    assert.equal(await shown("#g1"), false);
    assert.equal(await page.evaluate(() => document.querySelector("#shadow").shadowRoot.querySelector("#deep").getClientRects().length), 0);
  });
  await check("Stand-in scripts answer page callbacks without a request", async () => {
    hits.clear();
    await open("news.test", "/gpt");
    await page.waitForFunction(() => window.log.length >= 2, null, { timeout: 5000 });
    assert.deepEqual(await page.evaluate(() => [...log].sort()), ["gpt", "gtm"]);
    assert(![...hits].some((h) => /doubleclick|googletagmanager/.test(h)), [...hits].join());
  });
  await check("Ads off on one site keeps its trackers blocked and other sites unchanged", async () => {
    await send({ kind: "websiteRule", host: "news.test", value: { level: "Off", trackers: true, analysis: true } });
    await open("news.test", "/generic");
    assert.equal(await reach(at("ad.doubleclick.net", "/x")), true);
    assert.equal(await reach(at("sb.scorecardresearch.com", "/b")), false);
    assert.equal(await shown("#g1"), true);
    await open("other.test", "/generic");
    assert.equal(await reach(at("ad.doubleclick.net", "/x")), false);
    assert.equal(await shown("#g1"), false);
  });
  await check("Trackers off on one site keeps its ads blocked and other sites unchanged", async () => {
    await send({ kind: "websiteRule", host: "news.test", value: { level: "Default", trackers: false, analysis: true } });
    await open("news.test", "/generic");
    assert.equal(await reach(at("sb.scorecardresearch.com", "/b")), true);
    assert.equal(await reach(at("ad.doubleclick.net", "/x")), false);
    assert.equal(await shown("#g1"), false);
    await open("other.test");
    assert.equal(await reach(at("sb.scorecardresearch.com", "/b")), false);
    await send({ kind: "websiteRule", host: "news.test", value: null });
  });
  await check("Trusted sites and pause restore the page live, then protection returns", async () => {
    await open("news.test", "/generic");
    assert.equal(await shown("#g1"), false);
    await send({ kind: "trusted", host: "news.test", value: true });
    await page.waitForFunction(() => document.querySelector("#g1").getClientRects().length > 0);
    assert.equal(await reach(at("ad.doubleclick.net", "/x")), true);
    await send({ kind: "trusted", host: "news.test", value: false });
    await page.waitForFunction(() => !document.querySelector("#g1").getClientRects().length);
    await send({ kind: "adLevel", value: "Low" });
    await page.waitForFunction(() => document.querySelector("#g1").getClientRects().length > 0);
    assert.equal(await reach(at("ad.doubleclick.net", "/x")), false);
    await send({ kind: "adLevel", value: "Medium" });
  });
  await check("Bursts of new elements are covered", async () => {
    await open("news.test", "/generic");
    await page.waitForFunction(() => !document.querySelector("#g1").getClientRects().length);
    await page.evaluate(() => {
      // One change record for each element, as when a page builds a long feed.
      for (let i = 0; i < 1500; i++) {
        const item = document.createElement("div");
        document.body.append(item);
        item.innerHTML = `<p class="item-${i}">Item</p>`;
        if (i % 500 === 250) item.firstChild.className = ["ad-banner-container", "adsbygoogle-box", "AdContainer"][i % 3];
        if (i === 700) item.innerHTML = '<a class="late" href="https://ad.doubleclick.net/x">Ad</a><div id="AdBillboard2" class="adsbox">Ad</div>';
      }
    });
    await page.waitForFunction(() => !document.querySelector("#AdBillboard2").getClientRects().length, null, { timeout: 3000 });
    const kept = await page.evaluate(() => [...document.querySelectorAll('[class^="item-"]')].filter((x) => x.getClientRects().length).length);
    assert(kept > 1490, kept + " items stay visible");
  });
  const until = async (work, text, limit = 6000) => {
    for (const end = Date.now() + limit; ; await new Promise((r) => setTimeout(r, 60))) {
      const value = await work();
      if (value) return value;
      if (Date.now() > end) throw Error("Timed out: " + text);
    }
  };
  const rule = (block) => ({ level: "Default", trackers: true, analysis: true, block });
  const tabInfo = (host) => dash.evaluate(async (host) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url && new URL(t.url).hostname === host);
    const key = "blocks:" + tab.id;
    return { ...(await chrome.storage.session.get(key))[key], badge: await chrome.action.getBadgeText({ tabId: tab.id }) };
  }, host);
  await check("The count starts again on each page, names the hosts and fills the badge", async () => {
    await open("news.test");
    for (const url of [at("ad.doubleclick.net", "/1"), at("ad.doubleclick.net", "/2"), at("sb.scorecardresearch.com", "/b")]) await reach(url);
    const got = await until(async () => { const x = await tabInfo("news.test"); return x.n?.ads + x.n?.trackers === 3 && x.badge === "3" && x; }, "three blocks");
    assert.deepEqual([got.n.ads, got.n.trackers, got.hosts["ad.doubleclick.net"][0]], [2, 1, 2]);
    await send({ kind: "badge", value: false });
    await until(async () => (await tabInfo("news.test")).badge === "", "no badge");
    await send({ kind: "badge", value: true });
    await open("news.test");
    await until(async () => { const x = await tabInfo("news.test"); return x.n && x.n.ads + x.n.trackers === 0 && x.badge === ""; }, "a new count");
  });
  await check("Blocked pictures leave no empty box, and other broken pictures stay", async () => {
    await open("news.test", "/images");
    await until(async () => !(await shown("#ad")), "the ad box to close");
    assert.equal(await shown("#own"), true);
  });
  await check("Ad tabs close by themselves and normal new tabs stay open", async () => {
    await open("news.test", "/opener");
    const tabs = () => ctx.pages().map((p) => p.url()).filter((u) => /0i0i0i0|shop\.test/.test(u));
    const firstOpened = ctx.waitForEvent("page");
    await page.click("#ad");
    const first = await firstOpened;
    await until(() => first.isClosed(), "the ad tab to close");
    const adPage = ctx.waitForEvent("page");
    await page.click("#slow");
    const blank = await adPage;
    await until(() => blank.isClosed(), "the blank tab that moves to an ad to close", 8000);
    assert.deepEqual(tabs(), [], "a blank tab that moves to an ad");
    await page.click("#ok");
    await until(() => tabs().length === 1, "the normal new tab to stay open");
    assert.equal(tabs().length, 1);
    for (const p of ctx.pages()) if (/shop\.test/.test(p.url())) await p.close();
    await page.click("#under");
    await until(() => /\/opener$/.test(page.url()), "the page behind to return");
    // Chrome names the active tab as the opener, so this one must be gone before the next step.
    await until(() => tabs().some((u) => /shop\.test/.test(u)), "the normal tab on top");
    for (const p of ctx.pages()) if (/shop\.test/.test(p.url())) await p.close();
    // Most ad sites are in the table of ad hosts only, and not in the pop-up filters.
    const { core } = JSON.parse(fs.readFileSync(path.join(ext, "rules/index.json"), "utf8")).popups;
    const named = JSON.stringify(core);
    const adHost = JSON.parse(fs.readFileSync(path.join(ext, "rules/ads.json"), "utf8"))
      .filter((r) => r.action.type === "block" && Object.keys(r.condition).join() === "requestDomains")
      .flatMap((r) => r.condition.requestDomains).find((x) => /^[a-z]{12,}\.(?:com|site|online)$/.test(x) && !named.includes(x));
    await page.evaluate((href) => { document.querySelector("#ok").onclick = () => window.open(href); }, at(adHost));
    const listedOpened = ctx.waitForEvent("page");
    await page.click("#ok");
    const listed = await listedOpened;
    await until(() => listed.isClosed(), "a tab with a listed ad site to close: " + adHost);
    // A $third-party pop-up filter counts public suffixes: news.co.uk and ads.co.uk differ.
    await send({ kind: "myFilters", value: "||ads.co.uk^$popup,third-party" });
    await open("news.co.uk", "/opener");
    const thirdOpened = ctx.waitForEvent("page");
    await page.click("#third");
    const thirdTab = await thirdOpened;
    await until(() => thirdTab.isClosed(), "a third-party ad tab under a two-part suffix to close", 8000);
    await send({ kind: "myFilters", value: "" });
  });
  await check("Filters with extra operators work, and follow changes on the page", async () => {
    await send({ kind: "myFilters", value: 'news.test##div:has-text(/^\\s*Sponsored by/)\nnews.test##.tag-ad:upward(section)\nnews.test##div:matches-css(height: 90px)' });
    await open("news.test", "/steps");
    for (const s of ["#s1", "#s3", "#s4"]) assert.equal(await shown(s), false, s);
    for (const s of ["#s2", "#story"]) assert.equal(await shown(s), true, s);
    await page.evaluate(() => { document.querySelector("#s2 span").textContent = "Sponsored by Later"; });
    await until(async () => !(await shown("#s2")), "a label that changes");
    await page.evaluate(() => { document.querySelector("#s2 span").textContent = "Our story"; });
    await until(async () => shown("#s2"), "the box to come back");
    await send({ kind: "myFilters", value: "" });
  });
  await check("Hiding reaches closed shadow roots", async () => {
    await open("news.test", "/closed");
    await until(() => page.evaluate(() => !window.inside.querySelector("div").getClientRects().length), "the closed root");
    assert.equal(await page.evaluate(() => window.inside.querySelector("p").getClientRects().length), 1);
  });
  await check("The video ad stand-in lets the player go on to its video", async () => {
    await open("news.test", "/ima");
    await page.waitForFunction(() => window.log.length, null, { timeout: 5000 });
    assert.deepEqual(await page.evaluate(() => log), ["content"]);
  });
  await check("Optional lists do nothing until they are on, then hide and answer notices", async () => {
    await open("news.test", "/consent");
    assert.equal(await shown("#onetrust-consent-sdk"), true);
    await send({ kind: "list", name: "cookies", value: true });
    await open("news.test", "/consent");
    await until(async () => !(await shown("#onetrust-consent-sdk")) && !(await shown("#ACCETTA_COOKIES")), "the notices to hide");
    await open("0815.eu");
    assert.match(await page.evaluate(() => document.cookie), /cookie-preference=1/);
    await send({ kind: "list", name: "cookies", value: false });
    await open("news.test", "/consent");
    assert.equal(await shown("#onetrust-consent-sdk"), true);
  });
  await check("Page scripts from the lists run only on the sites they name", async () => {
    const probe = () => page.evaluate(() => {
      const s = document.createElement("script");
      s.textContent = "window.before=1;tmx_profiling_started=1;window.after=1";
      document.body.append(s);
      return [window.before, window.after];
    });
    await open("53.com");
    assert.deepEqual(await probe(), [1, undefined]);
    await open("news.test");
    assert.deepEqual(await probe(), [1, 1]);
  });
  await check("Site switches refuse scripts, frames and pop-ups on one site only", async () => {
    const state = () => page.evaluate(() => [window.own, window.ownFile, window.lib]);
    await open("news.test", "/site");
    assert.deepEqual(await state(), [1, 1, 1]);
    await send({ kind: "siteSwitch", host: "news.test", name: "outside", value: true });
    await send({ kind: "siteSwitch", host: "news.test", name: "frames", value: true });
    hits.clear();
    await open("news.test", "/site");
    assert.deepEqual(await state(), [1, 1, undefined]);
    assert(!hits.has("embed.test/"));
    await send({ kind: "siteSwitch", host: "news.test", name: "scripts", value: true });
    await open("news.test", "/site");
    assert.deepEqual(await state(), [undefined, undefined, undefined]);
    await open("other.test", "/site");
    assert.deepEqual(await state(), [1, 1, 1]);
    await send({ kind: "websiteRule", host: "news.test", value: rule(["popups"]) });
    await open("news.test", "/opener");
    await page.click("#ok");
    assert.equal(await page.evaluate(() => window.last), null);
    await send({ kind: "websiteRule", host: "news.test", value: null });
  });
  await check("Added lists block, hide and give no scripts to pages", async () => {
    await send({ kind: "source", url: tls("lists.test", "/my-list.txt") });
    await send({ kind: "source", url: tls("lists.test", "/hosts.txt") });
    await open("news.test");
    for (const host of ["blocked-by-list.test", "hosts-file.test"]) assert.equal(await reach(at(host, "/x")), false, host);
    await page.evaluate(() => { document.body.insertAdjacentHTML("beforeend", '<p class="from-list">a</p><p class="everywhere-from-list">b</p>'); });
    await until(async () => !(await shown(".from-list")) && !(await shown(".everywhere-from-list")), "both boxes");
    assert.equal(await page.evaluate(() => window.evil), undefined);
    const got = await dash.evaluate(async () => ({ info: (await chrome.storage.local.get("sourceInfo")).sourceInfo, sources: (await chrome.storage.local.get("state")).state.sources }));
    assert.equal(got.sources[0].title, "Team list");
    assert.equal(got.info[got.sources[0].url].filters, 3);
    for (const [url, text] of [[tls("lists.test"), /web page/], ["http://lists.test/a.txt", /https/], [tls("lists.test", "/missing"), /404/]])
      await assert.rejects(send({ kind: "source", url }), text);
    for (const { url } of got.sources) await send({ kind: "source", url, value: false });
    assert.equal(await reach(at("blocked-by-list.test", "/x")), true);
  });
  await check("A list update adds new filters and withdraws the ones that broke a site", async () => {
    await open("news.test");
    assert.equal(await reach(at("0i0i0i0.com", "/x")), false);
    assert.equal(await reach(at("brand-new-ads.test", "/x")), true);
    const began = Date.now();
    await send({ kind: "update" });
    console.log("  update took " + (Date.now() - began) + " ms");
    assert.equal(await reach(at("0i0i0i0.com", "/x")), true);
    assert.equal(await reach(at("brand-new-ads.test", "/x")), false);
    // Shuttle's own reviewed hosts stay blocked when one list drops them.
    for (const host of ["ad.doubleclick.net", "adnxs.com"]) assert.equal(await reach(at(host, "/x")), false, host);
    await open("news.test");
    await page.evaluate(() => { document.body.insertAdjacentHTML("beforeend", '<p class="brand-new-box">a</p><p class="fresh-generic-box">b</p>'); });
    await until(async () => !(await shown(".brand-new-box")) && !(await shown(".fresh-generic-box")), "both boxes");
    await page.goto(at("brand-new-scam.test", "/scam")).catch(() => {});
    await until(() => /blocked\.html\?/.test(page.url()), "a warning for a scam page that came with the update");
    const got = await dash.evaluate(async () => (await chrome.storage.local.get("listUpdate")).listUpdate);
    assert.equal(got.revision, revision + " " + revision);
    assert.equal(got.lists.easylist.added, 3);
  });
  await check("Addresses lose their tracking parts before the request, and signed ones stay whole", async () => {
    headers.length = 0;
    await open("news.test", "/generic?utm_source=mail&id=7&fbclid=abc");
    await open("news.test", "/generic?utm_source=mail&signature=abc");
    const seen = headers.filter(([url]) => url.startsWith("news.test/generic")).map(([url]) => url);
    assert.deepEqual(seen, ["news.test/generic?id=7", "news.test/generic?utm_source=mail&signature=abc"]);
  });
  await check("Sites get the do-not-sell signal while it is on", async () => {
    headers.length = 0;
    await open("news.test");
    assert.equal(headers.at(-1)[1]["sec-gpc"], "1");
    assert.equal(await page.evaluate(() => navigator.globalPrivacyControl), true);
    await send({ kind: "signals", value: false });
    await open("news.test");
    assert.equal(headers.at(-1)[1]["sec-gpc"], undefined);
    await send({ kind: "signals", value: true });
  });
  await check("Hiding something for good survives a reload, and undo brings it back", async () => {
    await open("news.test", "/steps");
    const ask = (kind) => dash.evaluate(async ([kind]) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.url?.includes("news.test"));
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, args: [kind], func: (kind) => chrome.runtime.sendMessage({ kind, selectors: ["#s2"] }) });
      return result;
    }, [kind]);
    assert.deepEqual(await ask("keep-hidden"), { ok: true });
    await open("news.test", "/steps");
    assert.equal(await shown("#s2"), false);
    assert.deepEqual(await ask("show-again"), { ok: true });
    await until(async () => shown("#s2"), "the box to come back");
  });
  await check("YouTube gets no ad schedule, however its player asks for one", async () => {
    const readAll = () => page.evaluate(async () => {
      const viaFetch = async (url, how = "json") => { const r = await fetch(url, { method: "POST", body: "{}" }); return how === "json" ? r.json() : JSON.parse(await r.text()); };
      const viaXhr = (url) => new Promise((done) => { const x = new XMLHttpRequest(); x.open("POST", url); x.onload = () => done(JSON.parse(x.responseText)); x.send("{}"); });
      const asRequest = async (url) => (await fetch(new Request(url, { method: "POST", body: "{}" }))).json();
      const answers = {
        page: window.ytInitialPlayerResponse, fetch: await viaFetch("/youtubei/v1/player?prettyPrint=false"), text: await viaFetch("/youtubei/v1/player?prettyPrint=false", "text"),
        request: await asRequest("/youtubei/v1/player?prettyPrint=false"), watch: await viaFetch("/youtubei/v1/get_watch?prettyPrint=false"),
        playlist: await viaFetch("/playlist?list=1"), xhr: await viaXhr("/youtubei/v1/player?prettyPrint=false"),
      };
      const ads = (x) => (x && typeof x === "object" ? Object.entries(x).flatMap(([k, v]) => [...(["adPlacements", "playerAds", "adSlots"].includes(k) && v !== undefined ? [k] : []), ...ads(v)]) : []);
      const plays = (x) => JSON.stringify(x).includes('"itag":18') && JSON.stringify(x).includes('"title":"Song"');
      return { ads: Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, [...new Set(ads(v))].filter((x) => x !== "playerAds").join()])), plays: Object.values(answers).every(plays), reels: (await viaFetch("/youtubei/v1/reel/reel_watch_sequence?prettyPrint=false")).entries.map((x) => x.command.reelWatchEndpoint.videoId) };
    });
    const none = { page: "", fetch: "", text: "", request: "", watch: "", playlist: "", xhr: "" };
    await open("", tls("www.youtube.com", "/watch"));
    const got = await readAll();
    assert.deepEqual(got.ads, none);
    assert.equal(got.plays, true, "the video itself must stay");
    assert.deepEqual(got.reels, ["short", "short"]);
    for (const s of ["#feed-ad", "#masthead-ad"]) assert.equal(await shown(s), false, s);
    for (const s of ["#feed-video", "#movie_player"]) assert.equal(await shown(s), true, s);
    // The "Experiencing interruptions?" message goes, and the other messages in the same box stay.
    const message = (text) => page.evaluate((text) => {
      let box = document.querySelector("snackbar-container");
      if (!box) document.querySelector("ytd-app").append((box = document.createElement("snackbar-container")));
      box.innerHTML = '<div class="ytSnackbarContainerSnackbarContainer ytSnackbarContainerOpened"><snackbar-view-model class="snackbarViewModelHost"><div class="snackbarViewModelTitle"><span role="text"></span></div></snackbar-view-model></div>';
      box.querySelector("span").textContent = text;
    }, text);
    for (const text of ["Experiencing interruptions?", "¿El video se interrumpe?", "Problème d'interruptions?", "La lecture de votre vidéo se bloque\u00a0?", "再生が中断されていますか？"]) {
      await message(text);
      await until(async () => !(await shown("snackbar-view-model")), text);
    }
    for (const text of ["Saved to Watch later", "Link copied to clipboard"]) {
      await message(text);
      await page.waitForTimeout(500);
      assert.equal(await shown("snackbar-view-model"), true, text);
    }
    // The switch for YouTube leaves the page as it was, and so do other sites.
    await send({ kind: "preset", name: "youtube", value: false });
    await open("", tls("www.youtube.com", "/watch"));
    assert.match((await readAll()).ads.fetch, /adPlacements/);
    await send({ kind: "preset", name: "youtube", value: true });
    await open("", tls("notyoutube.test", "/watch"));
    assert.match((await readAll()).ads.page, /adPlacements/);
  });
  await check("MSN loses its sponsored cards, also deep inside its components", async () => {
    await open("", tls("www.msn.com", "/msn"));
    for (const s of ["#native", "#stripe", "#shop", "#films"]) await until(async () => !(await shown(s)), s);
    for (const s of ["#story", "#mail"]) assert.equal(await shown(s), true, s);
    const inside = () => page.evaluate(() => {
      const root = document.querySelector("#feed").shadowRoot, seen = (el) => !!el.getClientRects().length;
      return [seen(root.querySelector("#ad1")), seen(deep.querySelector("#ad2")), seen(deep.querySelector("#ad3")), seen(root.querySelector("#card")), seen(deep.querySelector("#card2"))].join();
    });
    await until(async () => (await inside()) === "false,false,false,true,true", "the cards in nested components", 8000);
    assert.deepEqual(await page.evaluate(async () => (await (await fetch("/mestripewc/default/config")).json()).properties.tiles.map((x) => x.name)), ["Mail"]);
  });
  await check("A listed scam page opens a warning first, and one tab can go on", async () => {
    const [bad] = JSON.parse(fs.readFileSync(path.join(ext, "rules/harmful.json"), "utf8")).flatMap((r) => (r.condition.urlFilter ? [] : r.condition.requestDomains || []));
    hits.clear();
    await page.goto(at(bad, "/scam?a=1")).catch(() => {});
    await page.waitForFunction((bad) => document.body?.innerText.includes(bad), bad, { timeout: 8000 });
    assert.match(page.url(), /blocked\.html\?/);
    assert.equal([...hits].some((x) => x.startsWith(bad)), false, "the page must not load");
    await page.click("text=Visit Anyway");
    await until(async () => (await page.title()) === "Scam page", "the page after the choice");
    assert.match(page.url(), /\/scam\?a=1$/);
    const other = await ctx.newPage();
    await other.goto(at(bad, "/scam")).catch(() => {});
    await until(() => /blocked\.html/.test(other.url()), "a warning in another tab");
    await other.close();
    await send({ kind: "harmful", value: false });
    const third = await ctx.newPage();
    await third.goto(at(bad, "/scam"));
    assert.equal(await third.title(), "Scam page");
    await third.close();
  });
  await check("Turning protection off removes every rule, script and count", async () => {
    await send({ kind: "power", value: false });
    const got = await dash.evaluate(async () => ({
      sets: await chrome.declarativeNetRequest.getEnabledRulesets(), rules: (await chrome.declarativeNetRequest.getDynamicRules()).length,
      scripts: (await chrome.scripting.getRegisteredContentScripts()).length, badge: await chrome.action.getBadgeText({}),
    }));
    assert.deepEqual(got, { sets: [], rules: 0, scripts: 0, badge: "OFF" });
    await send({ kind: "power", value: true });
    await open("news.test");
    assert.equal(await reach(at("adnxs.com", "/x")), false);
  });
} finally {
  await ctx.close();
  server.close();
  secure.close();
  fs.rmSync(temp, { recursive: true });
}
if (failed) process.exitCode = 1;
