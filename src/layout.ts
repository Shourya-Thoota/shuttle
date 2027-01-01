// The names are unique per document, so page markup cannot accidentally opt in.
const suffix = Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) =>
  n.toString(36),
).join("-");
export const picked = "data-shuttle-picked-" + suffix;
export const inferred = "data-shuttle-ad-" + suffix;
export const gap = "data-shuttle-gap-" + suffix;
export const antiAdblock = "data-shuttle-aab-" + suffix;

const wrapper = "div,aside,section,figure,span,li,article";
const protectedContainer =
  'body,html,main,header,footer,nav,[role="main"],[role="navigation"],[contenteditable]';
// An answer region can be present before it receives text. An adjacent
// ad is still hidden, but must not collapse the region's parent.
const answerRegion = '#Odp5De,[data-attrid="AIOverview"],[data-attrid="AI Overview"],[data-ai-overview],[data-ai-mode],#b_copilot_search,[data-testid="ai-answer"],[data-testid="duckassist"]';
const adLabel =
  /^(?:advertisement|advertising|sponsored|sponsored content|sponsored by.*|promoted|paid post|paid placement|partner content|ad choices|adchoices|ads? by.*|about this ad|why this ad|close ad|ad|continue reading below)$/i;
const adWrapperHint =
  /(?:^|[\s_-])(?:ad[-_ ]?(?:wrap|wrapper|container|slot|unit|box|banner|holder|frame|outer|inner|section|block|sticky|leaderboard|billboard|rail|sidebar|placeholder)|dfp|gpt[-_ ]?ad|google[-_ ]?ad|sponsor(?:ed)?[-_ ]?(?:wrap|box|slot))(?:$|[\s_-])/i;

function isIgnorableChild(child: Node, adSelector: string, depth = 0): boolean {
  if (child.nodeType === Node.COMMENT_NODE) return true;
  if (child.nodeType === Node.TEXT_NODE) {
    const t = child.textContent?.trim() || "";
    return !t || (t.length < 48 && adLabel.test(t));
  }
  if (!(child instanceof Element)) return false;
  if (child.matches(adSelector)) return true;
  if (child.matches(answerRegion) || child.matches('[aria-busy="true"][role="region"],[aria-busy="true"][aria-live]')) return false;
  if (child.matches("script,style,template,noscript,link,meta,br,hr")) return true;
  if (child.hasAttribute("hidden") || child.getAttribute("aria-hidden") === "true") {
    const cs = getComputedStyle(child);
    if (cs.display === "none") return true;
  }
  // Ignore empty iframes/ins placeholders left behind after network rules block ad scripts.
  if (child.matches("iframe,ins")) {
    const src = child.getAttribute("src") || "";
    if (!child.children.length && (!src || src === "about:blank")) return true;
  }
  // Ignore small AdChoices / feedback / close icons inside ad slots.
  if (child.tagName === "SVG" || child.tagName === "svg") {
    const rect = child.getBoundingClientRect();
    if ((rect.width <= 48 && rect.height <= 48) || child.getAttribute("aria-hidden") === "true")
      return true;
  }
  // Ignore small pure label or ad-badge links/buttons ("Advertisement", "AdChoices", "×", etc.).
  if (child.matches("small,span,figcaption,div,p,label,a,button")) {
    const t = child.textContent?.trim() || "";
    const aria = (
      child.getAttribute("aria-label") ||
      child.getAttribute("title") ||
      ""
    ).trim();
    if (!child.children.length) {
      if (!t && !aria) return true;
      if (t.length < 48 && adLabel.test(t)) return true;
      if (aria.length < 48 && adLabel.test(aria)) return true;
    } else if (child.matches("a,button") && child.children.length <= 2) {
      const onlyIcons = Array.from(child.children).every(
        (c) => c.tagName === "SVG" || c.tagName === "svg" || c.tagName === "IMG",
      );
      if (onlyIcons && ((!t && !aria) || adLabel.test(t || aria))) return true;
    }
  }
  // Recursively treat nested empty / spacer / ad-only containers as ignorable up to depth 4.
  if (
    depth < 4 &&
    child.matches("div,span,aside,section,figure,ins,p,a,button") &&
    !child.matches(protectedContainer) &&
    child.childNodes.length <= 32
  ) {
    if (!child.childNodes.length) return true;
    const allIgnorable = Array.from(child.childNodes).every((n) =>
      isIgnorableChild(n, adSelector, depth + 1),
    );
    if (allIgnorable) return true;
  }
  return false;
}

function containsAdDescendant(el: Element, adSelector: string): boolean {
  if (el.matches(adSelector)) return true;
  return Boolean(el.querySelector(adSelector));
}

export function collapseAround(
  start: Element,
  adSelector: string,
  onCollapse?: (el: Element) => void,
) {
  let el: Element | null = start;
  // Walk up to 14 ancestor levels to collapse every outer ad-only wrapper and reserved spacer.
  for (let depth = 0; el && depth < 14; depth++, el = el.parentElement) {
    if (!el.matches(wrapper) || el.matches(protectedContainer)) break;
    // Never collapse an <article> unless it explicitly has ad wrapper classes/ids.
    if (
      el.tagName === "ARTICLE" &&
      !adWrapperHint.test(el.id + " " + (el.getAttribute("class") || ""))
    )
      break;
    // Allow collapsing role="region"/"complementary" only if it is strictly ad-only; protect other roles.
    const role = el.getAttribute("role");
    if (role && !["region", "complementary", "presentation", "none"].includes(role))
      break;

    let hasAd = false;
    let empty = el.childNodes.length <= 60;
    if (empty) {
      for (const child of el.childNodes) {
        if (child instanceof Element && containsAdDescendant(child, adSelector)) {
          hasAd = true;
          if (!child.matches(adSelector) && !isIgnorableChild(child, adSelector)) {
            empty = false;
            break;
          }
        } else if (!isIgnorableChild(child, adSelector)) {
          empty = false;
          break;
        }
      }
    }
    const shouldCollapse = empty && hasAd && !el.matches(answerRegion);
    const was = el.hasAttribute(gap);
    el.toggleAttribute(gap, shouldCollapse);
    if (shouldCollapse && !was) onCollapse?.(el);
    if (!was && !shouldCollapse) break;
  }
}
