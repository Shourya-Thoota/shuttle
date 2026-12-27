// Decide what page hiding applies to one document. The top page and every frame
// use the same answer, because a site choice belongs to the site in the address bar.
import { bucketKey, hostKeys } from "./buckets";
import { cosmeticExceptionsFor, cosmeticFor, type CosmeticEntry } from "./filters";
import { presetFor } from "./presets";
import selectors from "./cosmetics.json";
import { splitSelector } from "./procedural";
export { splitSelector };

export type View = {automatic?:boolean;compatSkip?:boolean} & Partial<Pick<import("./state").Settings,"websiteRules"|"disabledPresets"|"relaxed"|"adLevel">> & {
  on: boolean;
  trusted: string[];
  reduced?: boolean;
  identity?: boolean;
  cookies?:boolean;
  analysis?: boolean;
  analysisLevel?: import("./analysisLevel").AnalysisLevel;
  linkCleaner?: boolean;
  harmful?: boolean;
  blockedSites?: string[];
  unblockedSites?: string[];
  myCosmetic?: CosmeticEntry[];
  myCosmeticExceptions?: CosmeticEntry[];
  categories: string[];
};

const nameOf = (origin: string) => {
  try {
    return new URL(origin).hostname;
  } catch {
    return "";
  }
};

/** A blank or srcdoc frame has no hostname, so it takes the nearest parent's. */
export function pageHosts(at: Location = location) {
  const parents = Array.from(at.ancestorOrigins || [], nameOf);
  const host = at.hostname || parents.find(Boolean) || "";
  return { host, top: parents.length ? parents[parents.length - 1] || host : host };
}

export const within = (host: string, domain: string) =>
  host === domain || host.endsWith("." + domain);

/** Resolve the level for a site: a timed exception, then a site rule, then the default. */
export function siteLevel(s: View | undefined, top: string) {
  const enabled = Boolean(s?.on && !s.trusted.some((d) => within(top, d)));
  const rule = Object.entries(s?.websiteRules || {}).find(([d]) => within(top, d))?.[1];
  const level = Object.entries(s?.relaxed || {}).some(([d, t]) => within(top, d) && t > Date.now())
    ? "Off"
    : rule?.level && rule.level !== "Default"
      ? rule.level
      : s?.adLevel || "Medium";
  const on = enabled && !!s?.categories.includes("ads") && level !== "Off";
  // A site set to Medium keeps ads away without the lists that High adds.
  const extra = on && level !== "Low" && rule?.level !== "Medium";
  return { enabled, rule, level, on, extra };
}

export type Task = { selector: string; raw?: string; cssable?: boolean; tasks?: unknown[]; action?: string[] };
export type SiteFilters = {
  hide: string[];
  /** Pairs of a selector and the style that a filter gives it. */
  style: [string, string][];
  /** Filters that need the procedural helper of Shuttle. Updates and added lists use it. */
  steps: string[];
  /** The packaged ones, already parsed for the procedural helper of uBlock Origin. */
  tasks: Task[];
  except: Set<string>;
  generic: boolean;
  specific: boolean;
};
export const anyKey = "hide:any";
/** The few filters for "/^site\\d+\\.com$/" or "site.com/path": two patterns, the lines, and 1 for an optional list. */
export type Wide = [host: string, path: string, lines: string, more?: 1][];
export const wideKey = "hide:wide";
export const siteStorageKeys = (host: string) => [
  anyKey,
  wideKey, "cookieWide", "cookieGeneric",
  ...new Set(hostKeys(host).flatMap((name) => [bucketKey(name), bucketKey(name, "more:"),bucketKey(name,"cookie:")])),
];

/** Read this host's entries out of the storage records. */
export function siteFilters(data: Record<string, unknown>, host: string, extra = true, path = "", cookies=false, ads=true): SiteFilters {
  const out: SiteFilters = { hide: [], style: [], steps: [], tasks: [], except: new Set(), generic: true, specific: true };
  const found = new Set<string>();
  let keep = false;
  const read = (lines: string) => {
    for (const line of lines.split("\n")) {
      if (line === "!") out.generic = false;
      else if (line === "!+") keep = true;
      else if (line === "!s") out.specific = false;
      else if (line === "!!") out.generic = out.specific = false;
      else if (line[0] === "@") out.except.add(line.slice(1));
      else found.add(line);
    }
  };
  for (const name of hostKeys(host))
    for (const prefix of [...(ads?(extra?["hide:","more:"]:["hide:"]):[]),...(cookies?["cookie:"]:[])]) {
      const record = data[bucketKey(name, prefix)] as Record<string, string> | undefined;
      if (record && Object.hasOwn(record, name)) read(record[name]);
    }
  for (const [forHost, forPath, lines, more] of [...(ads?(data[wideKey] as Wide||[]):[]),...(cookies?(data.cookieWide as Wide||[]):[])])
    if ((extra || !more) && new RegExp(forHost).test(host) && new RegExp(forPath).test(path)) read(lines);
  if (keep) out.generic = true;
  if (!out.specific) return out;
  for (const line of found) {
    if (out.except.has(line)) continue;
    if (line.startsWith("?{")) {
      const task = JSON.parse(line.slice(1)) as Task;
      if (!out.except.has("?" + task.raw)) out.tasks.push(task);
    } else if (line[0] === "?") out.steps.push(line.slice(1));
    else if (line[0] === "$") out.style.push(line.slice(1).split("\t") as [string, string]);
    else out.hide.push(line);
  }
  return out;
}

/** Selectors that ship with Shuttle, plus the user's own, for this document. */
export function ownSelectors(s: View | undefined, host: string, top: string, site: SiteFilters) {
  const { enabled, level, on } = siteLevel(s, top);
  const preset = presetFor(host);
  const special = on && level !== "Low" && preset && !s?.disabledPresets?.includes(preset[0]) ? preset : undefined;
  const wanted = on ? [...(level !== "Low" ? ["cosmetic"] : []), ...(level === "High" ? ["annoyances"] : [])] : [];
  const mineOff = enabled ? cosmeticExceptionsFor(host, s?.myCosmeticExceptions || []) : new Set<string>();
  const shipped = [
    ...(special ? [special[4]] : []),
    ...selectors
      .filter(
        (r) =>
          wanted.includes(r.category) &&
          (r.domain !== "youtube.com" || special) &&
          (r.domain === "*" ? site.generic : within(host, r.domain)),
      )
      .map((r) => r.selector),
  ]
    .filter((x) => !mineOff.has(x))
    .flatMap(splitSelector)
    .filter((x) => !mineOff.has(x) && !site.except.has(x));
  const all = enabled ? cosmeticFor(host, s?.myCosmetic || [], s?.myCosmeticExceptions || []) : [];
  return {
    preset,
    special,
    known: [...new Set(shipped)],
    mine: all.filter((x) => !/^[?$]/.test(x)),
    mineSteps: all.filter((x) => /^[?$]/.test(x)).map((x) => (x[0] === "?" ? x.slice(1) : x.slice(1).replace("\t", ":style(") + ")")),
    mineOff,
  };
}
