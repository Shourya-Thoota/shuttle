
export type IconName =
  | "adBlock"
  | "analysis"
  | "tracker"
  | "identity"
  | "harmful"
  | "cookie"
  | "linkCleaner"
  | "vpn"
  | "hideElement"
  | "deviceControl"
  | "appearance"
  | "dashboard"
  | "settings"
  | "pause"
  | "play"
  | "chevronDown"
  | "chevronRight"
  | "close"
  | "search"
  | "shieldCheck"
  | "shieldAlert"
  | "overview"
  | "filterLists"
  | "trustedSites"
  | "customRules"
  | "activity"
  | "account"
  | "about"
  | "external"
  | "refresh"
  | "globe"
  | "lock"
  | "laptop"
  | "desktop"
  | "browserWindow"
  | "check"
  | "chevronLeft"
  | "pin";

const PATHS: Record<IconName, string> = {
  adBlock: "M4 6h16v12H4z M7.5 14.5 16.5 9.5",
  analysis: "M4 8V5h4m8 0h4v3M4 16v3h4m8 0h4v-3M7 12h2.5l1.8-3.5 2.4 7 1.8-3.5H17",
  tracker: "M12 3a9 9 0 1 0 9 9 M12 7a5 5 0 1 0 5 5 M12 12l6-6",
  identity: "M12 3l7.5 3v5c0 4.8-3.4 8.2-7.5 10-4.1-1.8-7.5-5.2-7.5-10V6z M9.5 12l1.8 1.8 3.5-3.8",
  harmful: "M12 3l7.5 3v5c0 4.8-3.4 8.2-7.5 10-4.1-1.8-7.5-5.2-7.5-10V6z M12 8.5v4m0 3h.01",
  cookie: "M20.5 12.5A8.5 8.5 0 1 1 11.5 3.5a3.6 3.6 0 0 0 4.4 4.4 3.6 3.6 0 0 0 4.6 4.6z M9 9.5h.01 M8.5 14.5h.01 M13.5 14.5h.01",
  linkCleaner: "M10 13a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11.2 6 M14 11a4 4 0 0 0-5.7 0L5.5 13.8a4 4 0 0 0 5.7 5.7L12.8 18",
  vpn: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3.6 9h16.8 M3.6 15h16.8 M12 3a14 14 0 0 1 0 18 M12 3a14 14 0 0 0 0 18",
  hideElement: "M4 9V4h5m6 0h5v5M4 15v5h5m3.5-8.5 7.5 3.5-3.5 1.2-1.8 3.8z",
  deviceControl: "M10 17H3V5h18v4M6 20h5m-3-3v3m6-9h7v9h-7zM17 18h1",
  appearance: "M3.5 18.5 9 5.5l5.5 13M5.5 14h7M15.5 11.5a2.8 2.8 0 0 1 5.5 0v7m0-5h-2.8a2.5 2.5 0 1 0 2.8 2.5",
  dashboard: "M4 13h6v7H4z M14 4h6v16h-6z M4 4h6v6H4z",
  settings: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z",
  pause: "M8 5h3v14H8z M14 5h3v14h-3z",
  play: "M7 5l12 7-12 7z",
  chevronDown: "M6 9l6 6 6-6",
  chevronRight: "M9 6l6 6-6 6",
  close: "M6 6l12 12M18 6 6 18",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M15.3 15.3 20 20",
  shieldCheck: "M12 3l7.5 3v5c0 4.8-3.4 8.2-7.5 10-4.1-1.8-7.5-5.2-7.5-10V6z M9 12l2 2 4-4",
  shieldAlert: "M12 3l7.5 3v5c0 4.8-3.4 8.2-7.5 10-4.1-1.8-7.5-5.2-7.5-10V6z M12 8v4m0 3.5h.01",
  overview: "M4 13h6v7H4z M14 4h6v16h-6z M4 4h6v6H4z",
  filterLists: "M4 6h16M7 12h10M10 18h4",
  trustedSites: "M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  customRules: "M12 5v14M5 12h14",
  activity: "M5 18v-7m4.5 7V6m5 12v-5m4.5 5V9",
  account: "M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20 M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M19 8v6M16 11h6",
  about: "M12 16v-4m0-4h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  external: "M14 5h5v5M19 5l-9 9M10 6H6v12h12v-4",
  refresh: "M20 11a8 8 0 1 0 2 5.3M20 4v7h-7",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3.6 9h16.8 M3.6 15h16.8 M12 3a14 14 0 0 1 0 18 M12 3a14 14 0 0 0 0 18",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z",
  laptop: "M4 6h16v10H4z M2 19h20",
  desktop: "M4 4h16a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 4zM12 17v3.5M8 20.5h8",
  browserWindow: "M5 4h14a2.5 2.5 0 0 1 2.5 2.5v11A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5v-11A2.5 2.5 0 0 1 5 4zM2.5 9h19M6 6.5h.01M9 6.5h.01",
  check: "M5 12.5l4.5 4.5L19 7.5",
  chevronLeft: "M15 6l-6 6 6 6",
  pin: "M9 3h6l-1 6 4 4H6l4-4z M12 13v8",
};

export function Icon({
  name,
  size = 16,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={"shuttleIcon " + className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

export function VibhavLogo({ size = 18 }: { size?: number }) {
  return (
    <img
      src="/vibhavgpt-logo.png"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      className="vibhavBtnLogo"
    />
  );
}
