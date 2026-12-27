import { antiAdblock, collapseAround, gap, inferred, picked } from "./layout";
import { scanPage } from "./scan";

export type DebugEvent = {
  kind: "ad" | "gap" | "tracker" | "cookie" | "anti-adblock" | "youtube" | "harmful";
  action: string;
  detail: string;
};

// Intelligent Analysis combines explicit ad disclosures, placement semantics,
// commercial attributes, ad-network redirects, and IAB dimensions while
// protecting editorial <article>, <main>, and <nav> content.
const placements = "aside,div,section,figure,ins,iframe";
const rejectButtons = [
  "#onetrust-reject-all-handler",
  "#CybotCookiebotDialogBodyButtonDecline",
  "#didomi-notice-disagree-button",
  "#truste-consent-required",
  ".cky-btn-reject",
  ".klaro .cn-decline",
  "button.sp_choice_type_13",
  '#qc-cmp2-ui button[mode="secondary"]',
  '#cookie-notice .cn-set-cookie[data-cookie-set="refuse"]',
].join(",");
const rejectContainers =
  "#onetrust-banner-sdk,#CybotCookiebotDialog,#didomi-host,#truste-consent-track,.cky-consent-container,.klaro,#qc-cmp2-ui,#cookie-notice";

// Universal cookie/consent container & reject button heuristics (for ALL sites).
const consentContainerHint =
  /(?:cookie|consent|gdpr|ccpa|privacy[-_ ]?(?:banner|modal|notice|dialog|popup|overlay|wall)|cmp[-_ ]?(?:box|modal|banner|container)|onetrust|cookiebot|didomi|quantcast|usercentrics|trustarc|osano)/i;
const consentTextHint =
  /\b(?:cookies?|your privacy|privacy preferences|manage preferences|we value your privacy|consent|tracking technologies|personal data)\b/i;
const rejectButtonText =
  /^(?:reject all|decline all|deny all|refuse all|reject optional|decline optional|reject non[- ]?essential|decline non[- ]?essential|only necessary|necessary only|essential only|only essential|continue without accepting|continue without agreeing|do not accept|do not consent|disagree|refuse|decline|reject|no,? thanks)$/i;

// Anti-adblock ("disable your ad blocker") wall/overlay detection.
const antiAdblockText =
  /(?:(?:disable|turn off|pause|whitelist|allowlist)\s+(?:your\s+)?(?:ad\s?blocker|adblock|blocking)|ad\s?blocker\s+detected|we\s+(?:noticed|see|detected)\s+(?:you(?:'re|\s+are)\s+using\s+)?an?\s+ad\s?blocker|please\s+(?:disable|turn off|pause)\s+(?:your\s+)?ad\s?blocker|support\s+(?:our\s+)?journalism\s+by\s+(?:disabling|turning off)\s+(?:your\s+)?ad\s?blocker|allow\s+ads\s+to\s+(?:continue|view|read))/i;
const antiAdblockAttr =
  /(?:adblock[-_ ]?(?:wall|modal|overlay|notice|banner|popup|detect|blocker|screen|message)|anti[-_ ]?adblock|fc-ab-root|admiral|blockadblock)/i;

// Explicit ad disclosures that unambiguously identify an ad container on their own.
const explicitAdLabel =
  /^(?:advertisement|advertising|paid advertisement|paid placement|paid partnership|ad choices|suggested ad|ads? by\s+.{1,24}|sponsored by\s+.{1,28}|promoted by\s+.{1,28})$/i;

// Standard ad/sponsored disclosures that pair with a link, image, iframe, or commercial attribute.
const label =
  /^(?:advertisement|advertising|paid advertisement|sponsored|sponsored content|sponsored post|sponsored link|sponsored by\s+.{1,28}|paid placement|paid post|paid partnership|partner content|branded content|promoted|promoted post|promoted by\s+.{1,28}|ad choices|ads? by\s+.{1,24}|recommended by\s+.{1,24}|ad)$/i;

const commercial =
  /(?:^|[\s_-])(?:ad[-_ ]?(?:unit|slot|frame|container|wrapper|banner|box|card|label|badge)|sponsor(?:ed)?|paid[-_ ]?placement|promoted|native[-_ ]?ad)(?:$|[\s_-])/i;
const adAttrNames = [
  "data-ad-slot",
  "data-ad-client",
  "data-ad-unit",
  "data-google-query-id",
  "data-sponsored",
  "data-native-ad",
  "data-ad-region",
  "data-ad",
];
const adRedirectHost =
  /(?:^|\.)(?:doubleclick\.net|googlesyndication\.com|adservice\.google\.|outbrain\.com|taboola\.com|criteo\.com|amazon-adsystem\.com|adnxs\.com|mgid\.com)$/i;
const iabSizes: readonly [number, number][] = [
  [300, 250],
  [728, 90],
  [320, 50],
  [320, 100],
  [970, 250],
  [970, 90],
  [160, 600],
  [300, 600],
  [336, 280],
  [250, 250],
  [300, 50],
];
const pixelHint =
  /(?:\/(?:pixel|beacon|track|collect|imp|impression|event|telemetry)(?:\.|\/|$))|(?:[?&](?:uid|cid|visitor_id|user_id|device_id|client_id|tracking_id)=)/i;

function matchesIab(w: number, h: number) {
  return (
    w > 0 &&
    h > 0 &&
    iabSizes.some(([a, b]) => Math.abs(w - a) <= 2 && Math.abs(h - b) <= 2)
  );
}

function hasAdAttribute(el: Element) {
  return adAttrNames.some((name) => el.hasAttribute(name));
}

function findDisclosure(el: Element): { disclosed: boolean; explicit: boolean } {
  const aria = (
    el.getAttribute("aria-label") ||
    el.getAttribute("title") ||
    el.getAttribute("data-label") ||
    ""
  ).trim();
  if (aria) {
    if (explicitAdLabel.test(aria)) return { disclosed: true, explicit: true };
    if (label.test(aria)) return { disclosed: true, explicit: false };
  }
  let disclosed = false;
  for (const child of Array.from(el.children)) {
    const candidates =
      child.childElementCount === 0 ? [child] : Array.from(child.children);
    for (const leaf of candidates) {
      if (leaf.childElementCount !== 0) continue;
      const text = (leaf.textContent || "").trim();
      if (!text || text.length > 44) continue;
      if (explicitAdLabel.test(text)) return { disclosed: true, explicit: true };
      if (label.test(text)) disclosed = true;
    }
  }
  return { disclosed, explicit: false };
}

function adScore(el: Element) {
  if (
    !el.matches(placements) ||
    (!el.children.length && el.tagName !== "IFRAME")
  )
    return 0;
  if (
    el.childElementCount > 20 ||
    el.matches('[role="main"],[role="navigation"],[contenteditable]') ||
    el.querySelector(
      "article,main,nav,form,textarea,video,[contenteditable=true]",
    ) ||
    (el.textContent?.length || 0) > 550
  )
    return 0;

  const attr = [
    el.id,
    el.getAttribute("class"),
    el.getAttribute("data-testid"),
  ].join(" ");
  const { disclosed, explicit } = findDisclosure(el);
  const paid = Boolean(
    el.querySelector(
      ':scope > a[rel~="sponsored"], :scope > div > a[rel~="sponsored"], :scope > p > a[rel~="sponsored"], a[rel~="sponsored"]',
    ),
  );
  const adAttr = hasAdAttribute(el);
  if (!disclosed && !paid && !adAttr) return 0;

  const media = el.querySelector("iframe,img,picture,ins,a[href]") || el;
  const hasInteractiveMedia =
    el.tagName === "IFRAME" ||
    Boolean(el.querySelector("iframe,img,picture,ins,a[href]"));
  const src = media.getAttribute("src") || media.getAttribute("href");
  let external = false;
  let adNetwork = false;
  if (src) {
    try {
      const u = new URL(src, location.href);
      external =
        /^https?:$/.test(u.protocol) && u.hostname !== location.hostname;
      adNetwork = external && adRedirectHost.test(u.hostname);
    } catch {}
  }

  let w = Number(media.getAttribute("width")),
    h = Number(media.getAttribute("height"));
  let format = matchesIab(w, h);
  if (!format && (disclosed || adAttr)) {
    const rect = media.getBoundingClientRect();
    if (rect.width && rect.height)
      format = matchesIab(Math.round(rect.width), Math.round(rect.height));
  }

  return (
    Number(explicit) * 3 +
    Number(disclosed) * 4 +
    Number(paid) * 4 +
    Number(adAttr) * 3 +
    Number(commercial.test(attr)) * 3 +
    Number(adNetwork) * 3 +
    Number(disclosed && hasInteractiveMedia) * 3 +
    Number(external) * 2 +
    Number(format) * 2
  );
}

function isTrackingPixel(el: Element): boolean {
  if (!(el instanceof HTMLImageElement)) return false;
  const src = el.getAttribute("src");
  if (!src) return false;
  const wAttr = el.getAttribute("width");
  const hAttr = el.getAttribute("height");
  const tiny =
    (wAttr === "1" || wAttr === "0") && (hAttr === "1" || hAttr === "0");
  if (!tiny) return false;
  try {
    const u = new URL(src, location.href);
    return (
      /^https?:$/.test(u.protocol) &&
      u.hostname !== location.hostname &&
      pixelHint.test(u.pathname + u.search)
    );
  } catch {
    return false;
  }
}

function isVisibleClickable(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLButtonElement && el.disabled) return false;
  if (el.getAttribute("aria-disabled") === "true") return false;
  if (!el.getClientRects().length) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
}

function isConsentOverlay(el: Element): boolean {
  if (
    el.matches("html,body,main,article,header,nav") ||
    el.querySelector("article,main")
  )
    return false;
  const attr =
    el.id +
    " " +
    (el.getAttribute("class") || "") +
    " " +
    (el.getAttribute("aria-label") || "");
  const isModalRole = el.matches('[role="dialog"],[role="alertdialog"],[aria-modal="true"]');
  const attrMatch = consentContainerHint.test(attr);
  if (!isModalRole && !attrMatch) {
    const cs = getComputedStyle(el);
    if (cs.position !== "fixed" && cs.position !== "sticky") return false;
  }
  const text = (el.textContent || "").slice(0, 1200);
  return consentTextHint.test(text);
}

function isAntiAdblockWall(el: Element): boolean {
  if (
    el.matches("html,body,main,article,header,nav") ||
    el.querySelector("article,main")
  )
    return false;
  const text = (el.textContent || "").trim();
  if (text.length < 18 || text.length > 1600) return false;
  const attr =
    el.id +
    " " +
    (el.getAttribute("class") || "") +
    " " +
    (el.getAttribute("aria-label") || "");
  const cs = getComputedStyle(el);
  const overlayLike =
    cs.position === "fixed" ||
    cs.position === "sticky" ||
    el.matches('[role="dialog"],[role="alertdialog"],[aria-modal="true"]') ||
    antiAdblockAttr.test(attr);
  if (!overlayLike) return false;
  return antiAdblockText.test(text);
}

function restorePageScroll() {
  for (const node of [document.documentElement, document.body]) {
    if (!node) continue;
    const cs = getComputedStyle(node);
    if (cs.overflow === "hidden" || cs.overflowY === "hidden") {
      node.style.setProperty("overflow", "auto", "important");
      node.style.setProperty("overflow-y", "auto", "important");
    }
    if (cs.filter && cs.filter.includes("blur")) {
      node.style.setProperty("filter", "none", "important");
    }
  }
}

function scoreSignature(el: Element): string {
  return (
    el.id +
    "|" +
    (el.getAttribute("class") || "") +
    "|" +
    (el.getAttribute("aria-label") || "") +
    "|" +
    el.childElementCount
  );
}

import {thresholds, type AnalysisLevel} from "./analysisLevel";

export function observePage(
  ads: boolean,
  trackers: boolean,
  cookieNotices: boolean,
  antiAdblockOn: boolean,
  known: string,
  onEvent?: (ev: DebugEvent) => void,
  level: AnalysisLevel = "Medium",
) {
  const adSelector = [known, `[${inferred}],[${picked}],[${gap}]`]
    .filter(Boolean)
    .join(",");
  const candidates = [
    adSelector,
    ads || antiAdblockOn ? placements : "",
    trackers ? "a[ping],area[ping],img[width]" : "",
    cookieNotices
      ? `${rejectButtons},[role="dialog"],[role="alertdialog"],[aria-modal="true"],div,aside,section,form`
      : "",
  ]
    .filter(Boolean)
    .join(",");
  const pingMarker = inferred + "-ping";
  const pixelMarker = inferred + "-pixel";
  const pings = new WeakMap<Element, string>();
  const scored = new WeakMap<Element, string>();
  const attempted = new WeakSet<Element>();
  const consentChecked = new WeakSet<Element>();

  function declineBannerButton(btn: Element, source: string) {
    if (attempted.has(btn) || !isVisibleClickable(btn)) return false;
    attempted.add(btn);
    btn.click();
    onEvent?.({
      kind: "cookie",
      action: "Declined cookie banner",
      detail: `${source}: "${(btn.textContent || "").trim().slice(0, 40)}"`,
    });
    return true;
  }

  function inspect(el: Element) {
    const wasAd = el.hasAttribute(inferred);
    if (ads && el.matches(placements)) {
      const sig = scoreSignature(el);
      if (scored.get(el) !== sig) {
        scored.set(el, sig);
        const matched = adScore(el) >= thresholds[level];
        el.toggleAttribute(inferred, matched);
        if (matched && !wasAd) {
          onEvent?.({
            kind: "ad",
            action: "Hid inferred ad",
            detail: `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}`,
          });
        }
      }
    }

    // Undetectable Anti-Adblock Wall Defuser
    if (
      antiAdblockOn &&
      !el.hasAttribute(antiAdblock) &&
      el.matches('div,aside,section,[role="dialog"],[role="alertdialog"]') &&
      isAntiAdblockWall(el)
    ) {
      el.setAttribute(antiAdblock, "");
      restorePageScroll();
      onEvent?.({
        kind: "anti-adblock",
        action: "Dismissed anti-adblock wall",
        detail: (el.id || el.getAttribute("class") || el.tagName).toString().slice(0, 60),
      });
    }

    const logGap = (wrapperEl: Element) => {
      onEvent?.({
        kind: "gap",
        action: "Collapsed ad space",
        detail: `${wrapperEl.tagName.toLowerCase()}${wrapperEl.id ? "#" + wrapperEl.id : ""}`,
      });
    };
    if (el.hasAttribute(gap)) collapseAround(el, adSelector, logGap);
    if ((wasAd || el.matches(adSelector)) && el.parentElement)
      collapseAround(el.parentElement, adSelector, logGap);

    if (trackers) {
      if (el.matches("a[ping],area[ping]")) {
        const raw = el.getAttribute("ping") || "";
        const cross = raw
          .trim()
          .split(/\s+/)
          .some((url) => {
            try {
              return new URL(url, location.href).origin !== location.origin;
            } catch {
              return false;
            }
          });
        if (cross) {
          pings.set(el, raw);
          el.setAttribute(pingMarker, "");
          el.removeAttribute("ping");
          onEvent?.({
            kind: "tracker",
            action: "Stripped link ping",
            detail: raw.slice(0, 80),
          });
        }
      }
      if (el.tagName === "IMG" && isTrackingPixel(el)) {
        el.setAttribute(inferred, "");
        el.setAttribute(pixelMarker, "");
        onEvent?.({
          kind: "tracker",
          action: "Hid 1x1 tracking pixel",
          detail: (el.getAttribute("src") || "").slice(0, 80),
        });
      }
    }

    if (cookieNotices) {
      // 1. Exact known CMP reject buttons (fast path)
      if (
        el instanceof HTMLButtonElement &&
        el.matches(rejectButtons) &&
        (el.matches("#onetrust-banner-sdk #onetrust-reject-all-handler") ||
          el.matches(
            "#CybotCookiebotDialog #CybotCookiebotDialogBodyButtonDecline",
          ) ||
          el.matches("#didomi-host #didomi-notice-disagree-button") ||
          el.matches("#truste-consent-track #truste-consent-required") ||
          el.matches(".cky-consent-container .cky-btn-reject") ||
          el.matches(".klaro .cn-decline") ||
          el.matches("button.sp_choice_type_13") ||
          el.matches('#qc-cmp2-ui button[mode="secondary"]') ||
          el.matches('#cookie-notice .cn-set-cookie[data-cookie-set="refuse"]'))
      ) {
        declineBannerButton(el, "Known CMP");
      } else if (!consentChecked.has(el) && isConsentOverlay(el)) {
        // 2. Universal heuristic auto-reject for ANY cookie/consent banner
        consentChecked.add(el);
        const controls = Array.from(
          el.querySelectorAll('button,a[role="button"],input[type="button"]'),
        );
        const match = controls.find((btn) => {
          const txt = (
            btn.textContent ||
            btn.getAttribute("aria-label") ||
            (btn as HTMLInputElement).value ||
            ""
          )
            .replace(/\s+/g, " ")
            .trim();
          return txt.length > 0 && txt.length <= 36 && rejectButtonText.test(txt);
        });
        if (match) declineBannerButton(match, "Universal auto-reject");
      }
    }
  }

  const stop = scanPage(
    candidates,
    [
      "class",
      "id",
      "src",
      "href",
      "aria-label",
      "title",
      "rel",
      "ping",
      "hidden",
      "style",
      "disabled",
      "data-ad-slot",
      "data-ad-client",
      "data-ad-unit",
      "data-sponsored",
      "data-testid",
      picked,
    ],
    inspect,
    (el) => {
      scored.delete(el);
      if (el.parentElement) scored.delete(el.parentElement);
      for (
        let n: Element | null = el, i = 0;
        n && i < 10;
        n = n.parentElement, i++
      )
        if (n.hasAttribute(gap)) collapseAround(n, adSelector);
      if (el.matches(candidates)) inspect(el);
      if (ads && el.parentElement?.matches(placements))
        inspect(el.parentElement);
      if (cookieNotices && el.matches(rejectContainers))
        el.querySelectorAll(rejectButtons).forEach(inspect);
    },
  );

  return () => {
    stop();
    document
      .querySelectorAll(`[${inferred}],[${gap}],[${antiAdblock}]`)
      .forEach((el) => {
        el.removeAttribute(inferred);
        el.removeAttribute(gap);
        el.removeAttribute(antiAdblock);
        el.removeAttribute(pixelMarker);
      });
    document.querySelectorAll("[" + pingMarker + "]").forEach((el) => {
      const ping = pings.get(el);
      if (ping && !el.hasAttribute("ping")) el.setAttribute("ping", ping);
      el.removeAttribute(pingMarker);
    });
  };
}
