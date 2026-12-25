// Local multi-layer site safety evaluator for Shuttle's Harmful Site Blocker.
// Runs entirely on-device using URL heuristics, brand-impersonation checks,
// IDN homograph detection, user lists, and on-page form/overlay inspection.

export type ThreatRisk = "manual" | "critical" | "high" | "safe";

export type ThreatVerdict = {
  blocked: boolean;
  score: number;
  risk: ThreatRisk;
  category: string;
  reasons: string[];
};

const safeVerdict: ThreatVerdict = {
  blocked: false,
  score: 0,
  risk: "safe",
  category: "",
  reasons: [],
};

// Standard browser safety test fixtures for verifying the block page.
const testThreatHosts = new Set([
  "testsafebrowsing.appspot.com",
  "malware.testing.google.test",
  "phishing.testing.google.test",
  "unwanted.testing.google.test",
]);

const protectedBrands: { brand: string; roots: string[]; label: string }[] = [
  { brand: "google", roots: ["google.com", "google.co.uk", "google.ca", "google.de", "google.fr", "google.co.jp", "googleapis.com", "googleusercontent.com", "youtube.com", "gmail.com"], label: "Google" },
  { brand: "apple", roots: ["apple.com", "icloud.com", "mzstatic.com", "cdn-apple.com"], label: "Apple" },
  { brand: "icloud", roots: ["icloud.com", "apple.com"], label: "iCloud" },
  { brand: "microsoft", roots: ["microsoft.com", "live.com", "office.com", "office365.com", "outlook.com", "azure.com", "xbox.com", "msn.com", "bing.com", "microsoftonline.com"], label: "Microsoft" },
  { brand: "outlook", roots: ["outlook.com", "live.com", "microsoft.com", "office.com"], label: "Outlook" },
  { brand: "paypal", roots: ["paypal.com", "paypalobjects.com"], label: "PayPal" },
  { brand: "amazon", roots: ["amazon.com", "amazon.co.uk", "amazon.ca", "amazon.de", "amazon.fr", "amazon.co.jp", "amazonaws.com", "aws.amazon.com"], label: "Amazon" },
  { brand: "netflix", roots: ["netflix.com", "nflxext.com"], label: "Netflix" },
  { brand: "chase", roots: ["chase.com", "jpmorganchase.com", "jpmorgan.com"], label: "Chase" },
  { brand: "bankofamerica", roots: ["bankofamerica.com", "bofa.com"], label: "Bank of America" },
  { brand: "wellsfargo", roots: ["wellsfargo.com"], label: "Wells Fargo" },
  { brand: "citibank", roots: ["citi.com", "citibank.com"], label: "Citibank" },
  { brand: "capitalone", roots: ["capitalone.com"], label: "Capital One" },
  { brand: "coinbase", roots: ["coinbase.com"], label: "Coinbase" },
  { brand: "binance", roots: ["binance.com", "binance.us"], label: "Binance" },
  { brand: "metamask", roots: ["metamask.io"], label: "MetaMask" },
  { brand: "steam", roots: ["steampowered.com", "steamcommunity.com", "steamstatic.com"], label: "Steam" },
  { brand: "steamcommunity", roots: ["steamcommunity.com", "steampowered.com"], label: "Steam" },
  { brand: "discord", roots: ["discord.com", "discordapp.com", "discord.gg"], label: "Discord" },
  { brand: "roblox", roots: ["roblox.com"], label: "Roblox" },
  { brand: "instagram", roots: ["instagram.com"], label: "Instagram" },
  { brand: "facebook", roots: ["facebook.com", "fb.com", "meta.com"], label: "Facebook" },
  { brand: "whatsapp", roots: ["whatsapp.com", "whatsapp.net"], label: "WhatsApp" },
  { brand: "github", roots: ["github.com", "githubusercontent.com", "github.io"], label: "GitHub" },
  { brand: "dropbox", roots: ["dropbox.com"], label: "Dropbox" },
  { brand: "docusign", roots: ["docusign.com", "docusign.net"], label: "DocuSign" },
  { brand: "stripe", roots: ["stripe.com"], label: "Stripe" },
  { brand: "usps", roots: ["usps.com"], label: "USPS" },
  { brand: "fedex", roots: ["fedex.com"], label: "FedEx" },
  { brand: "dhl", roots: ["dhl.com"], label: "DHL" },
  { brand: "spotify", roots: ["spotify.com"], label: "Spotify" },
  { brand: "adobe", roots: ["adobe.com"], label: "Adobe" },
  { brand: "linkedin", roots: ["linkedin.com"], label: "LinkedIn" },
];

const riskyTlds = new Set([
  "zip", "mov", "tk", "ml", "ga", "cf", "gq", "top", "xyz", "click",
  "loan", "work", "buzz", "surf", "monster", "cam", "icu", "cfd", "sbs", "quest",
]);

const lureWords =
  /(?:^|[-_./])(?:login|log-in|signin|sign-in|verify|verification|secure|security|account|update|billing|wallet|recover|recovery|suspend|suspended|unlock|confirm|password|credential|banking|support|helpdesk|claim|prize|gift|airdrop|reward|invoice|alert|warning)(?:$|[-_./])/i;

const riskyExtensions = /\.(?:exe|scr|msi|bat|cmd|vbs|ps1|hta|pif|apk)(?:$|[?#])/i;
const downloadLure =
  /(?:invoice|receipt|update|flash|codec|security|patch|scanner|antivirus|verify|document|statement)/i;

const safeFormProcessors = [
  "stripe.com", "paypal.com", "auth0.com", "okta.com", "google.com",
  "apple.com", "microsoft.com", "microsoftonline.com", "shopify.com",
  "braintreegateway.com", "adyen.com", "square.site", "squareup.com",
];

const scareAlertRegex =
  /(?:your (?:computer|pc|mac|device|system) (?:is|has been) (?:infected|locked|blocked|compromised)|windows defender (?:alert|security warning)|apple security (?:alert|warning)|call (?:microsoft|apple|windows|tech) support|critical virus detected|system alert.*call toll)/i;

const walletRecoveryRegex =
  /(?:enter your (?:12|24)[- ]?word|secret recovery phrase|seed phrase|mnemonic phrase|import (?:your )?(?:wallet|seed)|paste your recovery)/i;

function hostCovers(parent: string, child: string) {
  return child === parent || child.endsWith("." + parent);
}

function isLocalOrFixtureHost(host: string) {
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    host.endsWith(".localhost")
  )
    return true;
  if (host.endsWith(".test") && !host.endsWith(".testing.google.test"))
    return true;
  return false;
}

function isPublicIpv4(host: string) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31))
    return false;
  return true;
}

function normalizeLeet(s: string) {
  return s
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/1/g, "l")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/vv/g, "w")
    .replace(/rn/g, "m");
}

function editDistanceOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0,
    j = 0,
    edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function registrableBase(host: string) {
  const parts = host.split(".");
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join(".");
  if (["co.uk", "co.jp", "com.au", "com.br", "co.in"].includes(lastTwo) && parts.length >= 3)
    return parts.slice(-3).join(".");
  return lastTwo;
}

export function evaluateUrl(
  rawUrl: string,
  blockedSites: string[] = [],
  unblockedSites: string[] = [],
): ThreatVerdict {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return safeVerdict;
  }
  if (!/^https?:$/.test(u.protocol)) return safeVerdict;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return safeVerdict;

  if (unblockedSites.some((h) => hostCovers(h, host))) return safeVerdict;

  if (blockedSites.some((h) => hostCovers(h, host))) {
    return {
      blocked: true,
      score: 100,
      risk: "manual",
      category: "Blocked Site",
      reasons: ["Listed in your Harmful Sites blocklist."],
    };
  }

  if (isLocalOrFixtureHost(host)) return safeVerdict;

  let score = 0;
  let category = "Suspicious Site";
  const reasons: string[] = [];
  const pathAndQuery = (u.pathname + u.search).toLowerCase();
  const labels = host.split(".");
  const tld = labels[labels.length - 1] || "";
  const root = registrableBase(host);
  const sld = root.split(".")[0] || "";

  if (
    testThreatHosts.has(host) ||
    Array.from(testThreatHosts).some((t) => hostCovers(t, host))
  ) {
    score += 95;
    category = "Known Unsafe Site";
    reasons.push("Matches a documented browser-safety test or unsafe host.");
  }

  if (u.username || u.password) {
    score += 85;
    category = "Deceptive URL";
    reasons.push("Contains an embedded '@' username trick often used to disguise unsafe links.");
  }

  if (labels.some((l) => l.startsWith("xn--"))) {
    score += 55;
    category = "Lookalike Domain";
    reasons.push("Uses internationalized punycode (xn--) characters often abused for lookalike spoofing.");
    if (lureWords.test(pathAndQuery) || riskyTlds.has(tld)) {
      score += 25;
      reasons.push("Combines a punycode domain with account or security lure terms.");
    }
  }

  const normalizedSld = normalizeLeet(sld);
  const fullHostNoRoot = labels.slice(0, -2).join(".");
  for (const entry of protectedBrands) {
    if (entry.roots.some((r) => hostCovers(r, host))) break;

    const inSubdomain =
      fullHostNoRoot.includes(entry.brand) ||
      normalizeLeet(fullHostNoRoot).includes(entry.brand);
    const inSldCompound =
      sld !== entry.brand &&
      (sld.includes(entry.brand) || normalizedSld.includes(entry.brand)) &&
      (sld.includes("-") || lureWords.test(host) || lureWords.test(pathAndQuery) || riskyTlds.has(tld));
    const isTypo =
      entry.brand.length >= 5 &&
      sld.length >= 4 &&
      Math.abs(normalizedSld.length - entry.brand.length) <= 1 &&
      (editDistanceOne(normalizedSld, entry.brand) || editDistanceOne(sld, entry.brand));

    if (inSubdomain) {
      score += 60;
      category = "Impersonation Risk";
      reasons.push(`Places "${entry.label}" in a subdomain on an unrelated domain (${root}).`);
      break;
    }
    if (isTypo) {
      score += 65;
      category = "Lookalike Domain";
      reasons.push(`Closely mimics "${entry.label}" (${sld}) on an unofficial domain.`);
      break;
    }
    if (inSldCompound) {
      score += 55;
      category = "Impersonation Risk";
      reasons.push(`Combines "${entry.label}" with account or security terms on an unofficial domain.`);
      break;
    }
  }

  if (isPublicIpv4(host)) {
    score += 35;
    if (lureWords.test(pathAndQuery) || riskyExtensions.test(pathAndQuery)) {
      score += 40;
      category = "Suspicious IP Host";
      reasons.push("Served directly from a raw IP address with account or download lure paths.");
    }
  }

  const hasLure = lureWords.test(host) || lureWords.test(pathAndQuery);
  if (riskyTlds.has(tld) && hasLure) {
    score += 45;
    if (category === "Suspicious Site") category = "Deceptive Site";
    reasons.push(`Uses a frequently abused .${tld} domain combined with account or urgency terms.`);
  }
  if (labels.length >= 5 && hasLure) {
    score += 35;
    reasons.push("Uses an unusually deep subdomain chain alongside login or verification terms.");
  }
  if (riskyExtensions.test(pathAndQuery) && (downloadLure.test(pathAndQuery) || riskyTlds.has(tld))) {
    score += 75;
    category = "Risky Download";
    reasons.push("Links directly to an executable or script file using common lure naming.");
  }
  if (u.protocol === "http:" && /(?:login|signin|password|banking|wallet|verify)/i.test(pathAndQuery) && score >= 35) {
    score += 20;
    reasons.push("Requests sensitive account actions over an unencrypted HTTP connection.");
  }

  const blocked = score >= 70;
  return {
    blocked,
    score: Math.min(100, score),
    risk: !blocked ? "safe" : score >= 85 ? "critical" : "high",
    category: blocked ? category : "",
    reasons,
  };
}

export function evaluateDocument(
  rawUrl: string,
  doc: Document,
  unblockedSites: string[] = [],
): ThreatVerdict {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return safeVerdict;
  }
  if (!/^https?:$/.test(u.protocol)) return safeVerdict;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || isLocalOrFixtureHost(host)) return safeVerdict;
  if (unblockedSites.some((h) => hostCovers(h, host))) return safeVerdict;

  let score = 0;
  let category = "Deceptive Page";
  const reasons: string[] = [];

  const titleText = (doc.title || "").slice(0, 200);
  const headings = Array.from(doc.querySelectorAll("h1,h2,[role='alertdialog'],[role='dialog']"))
    .slice(0, 12)
    .map((el) => (el.textContent || "").trim())
    .join(" ")
    .slice(0, 1200);
  const sampleText = `${titleText} ${headings}`;

  if (scareAlertRegex.test(sampleText)) {
    score += 85;
    category = "Scareware Alert";
    reasons.push("Displays a fake system-warning or tech-support scareware alert.");
  }

  const hasInputs = Boolean(doc.querySelector("input,textarea"));
  if (hasInputs && walletRecoveryRegex.test(sampleText)) {
    const isWalletOfficial = ["metamask.io", "coinbase.com", "ledger.com", "trezor.io", "phantom.app"].some((r) =>
      hostCovers(r, host),
    );
    if (!isWalletOfficial) {
      score += 85;
      category = "Wallet Impersonation";
      reasons.push("Requests a wallet recovery phrase on an unofficial website.");
    }
  }

  const forms = Array.from(doc.querySelectorAll("form")).slice(0, 12);
  const root = registrableBase(host);
  for (const form of forms) {
    const hasSensitiveInput = Boolean(
      form.querySelector(
        'input[type="password"], input[autocomplete*="cc-number"], input[name*="cardnumber" i], input[name*="cvv" i]',
      ),
    );
    if (!hasSensitiveInput) continue;

    const action = form.getAttribute("action");
    if (action && /^https?:\/\//i.test(action)) {
      try {
        const dest = new URL(action);
        const destRoot = registrableBase(dest.hostname.toLowerCase());
        const isSafeProcessor = safeFormProcessors.some((r) =>
          hostCovers(r, dest.hostname.toLowerCase()),
        );
        if (destRoot !== root && !isSafeProcessor) {
          score += 75;
          category = "Unsafe Credential Form";
          reasons.push(`Submits password or card fields to an unrelated domain (${destRoot}).`);
          break;
        }
      } catch {}
    }

    if (form.querySelector('input[type="password"]')) {
      const lowerSample = sampleText.toLowerCase();
      for (const entry of protectedBrands) {
        if (entry.roots.some((r) => hostCovers(r, host))) continue;
        const claimsBrandLogin = new RegExp(
          `(?:sign ?in|log ?in|verify|account).{0,24}\\b${entry.brand}\\b|\\b${entry.brand}\\b.{0,24}(?:sign ?in|log ?in|account|security|verify)`,
          "i",
        ).test(lowerSample);
        if (claimsBrandLogin) {
          score += 80;
          category = "Impersonated Login";
          reasons.push(`Impersonates a ${entry.label} sign-in page on an unrelated domain (${root}).`);
          break;
        }
      }
      if (score >= 70) break;
    }
  }

  const blocked = score >= 70;
  return {
    blocked,
    score: Math.min(100, score),
    risk: !blocked ? "safe" : score >= 85 ? "critical" : "high",
    category: blocked ? category : "",
    reasons,
  };
}
