export const systems = {
  Computer: ["Windows", "macOS", "Linux", "Chrome OS"],
  Mobile: ["iOS", "Android"],
} as const;
export type Kind = keyof typeof systems;
export type OS = (typeof systems)[Kind][number];
export type BrowserName = "Chrome" | "Firefox" | "Edge" | "Safari";
export function browsers(os: OS): BrowserName[] {
  if (os === "Chrome OS") return ["Chrome"];
  const result: BrowserName[] = ["Chrome", "Firefox", "Edge"];
  if (os === "iOS" || os === "macOS") result.push("Safari");
  return result;
}
export type Profile = {
  browser?: BrowserName;
  customSize?: boolean;
  sizeOnly?: boolean;
  kind: Kind;
  os: OS;
  width: number;
  height: number;
};

export function valid(p: Profile) {
  return (
    !!p &&
    (p.kind === "Mobile" || p.kind === "Computer") &&
    systems[p.kind].some((os) => os === p.os) &&
    browsers(p.os).includes(p.browser ?? "Chrome") &&
    [p.width, p.height].every(
      (n) => Number.isInteger(n) && n >= 240 && n <= 4096,
    )
  );
}
export function nativeProfile(
  ua: string,
  width: number,
  height: number,
): Profile {
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /CrOS/.test(ua)
        ? "Chrome OS"
        : /Macintosh/.test(ua)
          ? "macOS"
          : /Windows/.test(ua)
            ? "Windows"
            : "Linux";
  return {
    kind: os === "Android" || os === "iOS" ? "Mobile" : "Computer",
    os,
    ...(/Edg[AiOS]*\//.test(ua) ? { browser: "Edge" as const } : {}),
    width,
    height,
  };
}
const platforms = {
  Windows: ["Windows NT 10.0; Win64; x64", "Win32", "15.0.0"],
  macOS: ["Macintosh; Intel Mac OS X 10_15_7", "MacIntel", "14.5.0"],
  Linux: ["X11; Linux x86_64", "Linux x86_64", "6.8.0"],
  "Chrome OS": ["X11; CrOS x86_64 15917.0.0", "Linux x86_64", "15917.0.0"],
  Android: ["Linux; Android 10; K", "Linux armv8l", "14.0.0"],
  iOS: ["iPhone; CPU iPhone OS 18_5 like Mac OS X", "iPhone", "18.5.0"],
};
export function identity(
  { kind, os, browser = "Chrome" }: Profile,
  ua: string,
) {
  const major = ua.match(/Chrome\/(\d+)/)?.[1] || "145";
  const [token, platform, platformVersion] = platforms[os];
  const mobile = kind === "Mobile";
  const version = major + ".0.0.0";
  const prefix = "Mozilla/5.0 (" + token + ") AppleWebKit/";
  let userAgent =
    prefix +
    "537.36 (KHTML, like Gecko) Chrome/" +
    version +
    (mobile ? " Mobile" : "") +
    " Safari/537.36";
  if (os === "iOS") {
    const product =
      browser === "Safari"
        ? "Version/18.5"
        : browser === "Firefox"
          ? "FxiOS/145.0"
          : (browser === "Edge" ? "EdgiOS/" : "CriOS/") + version;
    userAgent =
      prefix +
      "605.1.15 (KHTML, like Gecko) " +
      product +
      " Mobile/15E148 Safari/604.1";
  } else if (browser === "Safari") {
    userAgent =
      prefix + "605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
  } else if (browser === "Firefox") {
    const system =
      os === "Android"
        ? "Android 14; Mobile"
        : os === "macOS"
          ? "Macintosh; Intel Mac OS X 10.15"
          : os === "Chrome OS"
            ? "X11; Linux x86_64"
            : token;
    userAgent =
      "Mozilla/5.0 (" +
      system +
      "; rv:145.0) Gecko/" +
      (mobile ? "145.0" : "20100101") +
      " Firefox/145.0";
  } else if (browser === "Edge")
    userAgent += (mobile ? " EdgA/" : " Edg/") + version;
  const brands = (
    browser === "Safari" || browser === "Firefox" || os === "iOS"
      ? []
      : ["Chromium", browser === "Edge" ? "Microsoft Edge" : "Google Chrome"]
  ).map((brand) => ({ brand, version: major }));
  return {
    userAgent,
    platform,
    userAgentMetadata: {
      brands,
      fullVersionList: brands.map((b) => ({ ...b, version })),
      fullVersion: version,
      platform: os,
      platformVersion,
      mobile,
      architecture: mobile ? "arm" : "x86",
      bitness: "64",
      model: os === "Android" ? "Pixel 8" : os === "iOS" ? "iPhone" : "",
      wow64: false,
      formFactors: [kind === "Mobile" ? "Mobile" : "Desktop"],
    },
  };
}
