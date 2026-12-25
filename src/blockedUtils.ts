type ParsedBlockedParams = {
  targetUrl: string;
  host: string;
  score: number;
  riskLabel: string;
  category: string;
  reasons: string[];
  /** Chrome refused the page before it loaded, because a list names it. */
  listed: boolean;
};

const RISK_LABELS: Record<string, string> = {
  manual: "Blocked by Your List",
  blocked: "Blocked by Your List",
  critical: "Critical Risk",
  high: "High Risk",
};

export function riskLabelFor(rawRisk: string | null): string {
  const key = (rawRisk || "").trim().toLowerCase();
  if (RISK_LABELS[key]) return RISK_LABELS[key];
  if (rawRisk && rawRisk.trim()) return rawRisk.trim();
  return "High Risk";
}

function parseBlockedReasons(rawReasons: string | null): string[] {
  if (!rawReasons) return ["Flagged by Shuttle Harmful Site Blocker."];
  try {
    const parsed: unknown = JSON.parse(rawReasons);
    if (Array.isArray(parsed)) {
      const cleaned = parsed
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean);
      if (cleaned.length) return cleaned;
    }
  } catch {
    // Fall back safely if query parameter was malformed.
  }
  return ["Flagged by Shuttle Harmful Site Blocker."];
}

export function parseBlockedParams(search: string): ParsedBlockedParams {
  const params = new URLSearchParams(search);
  const rawUrl = params.get("url") || "";
  let targetUrl = "";
  let derivedHost = "";
  try {
    const u = new URL(rawUrl);
    if (u.protocol === "http:" || u.protocol === "https:") {
      targetUrl = u.href;
      derivedHost = u.hostname.toLowerCase().replace(/\.$/, "");
    }
  } catch {
    targetUrl = "";
  }
  const host = (derivedHost || params.get("host") || "Unknown site")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "");
  const rawScore = Number(params.get("score") ?? NaN);
  const score = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, Math.round(rawScore)))
    : 85;
  const riskLabel = riskLabelFor(params.get("risk"));
  const category = (params.get("category") || "Harmful Site").trim();
  const reasons = parseBlockedReasons(params.get("reasons"));
  return { targetUrl, host, score, riskLabel, category, reasons, listed: params.get("listed") === "1" };
}

/** What the warning says about a page that the uBlock Badware list names. */
export const listedParams = (url: string) =>
  new URLSearchParams({
    url, listed: "1", score: "100", risk: "critical", category: "Listed as Harmful",
    reasons: JSON.stringify(["The uBlock Badware list names this address. The list covers scams, fake downloads and malware."]),
  }).toString();
