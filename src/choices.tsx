// The picture cards for theme and layout. Setup and the Appearance page share them.
import { title } from "./ui";
import type { View } from "./view";

export const accentPresets = [
  { name: "Shuttle Blue", value: "#2869b4" },
  { name: "Forest", value: "#237243" },
  { name: "Teal", value: "#08746c" },
  { name: "Violet", value: "#7540ac" },
  { name: "Clay", value: "#b4480e" },
  { name: "Rose", value: "#b02b59" },
  { name: "Graphite", value: "#465267" },
];

type Theme = "system" | "light" | "dark";
const Mini = ({ full }: { full?: boolean }) => (
  <span className={"mini" + (full ? " full" : "")} aria-hidden="true">
    {full ? (
      <>
        <span className="miniCol"><i /><i /><i /><i /><i /></span>
        <span className="miniCol wide"><b /><i /><i /></span>
      </>
    ) : (
      <>
        <b />
        <span className="miniTiles"><i /><i /><i /><i /></span>
      </>
    )}
  </span>
);

export function ThemeChoice({ value, busy, pick }: { value: string; busy: boolean; pick: (t: Theme) => void }) {
  return (
    <div className="choiceCards three" role="group" aria-label="Color theme">
      {(["system", "light", "dark"] as const).map((t) => (
        <button type="button" key={t} className="choiceCard" aria-pressed={value === t} disabled={busy} onClick={() => pick(t)}>
          <span className={"miniSky " + t}>
            {t === "system" ? <><span className="half light"><Mini /></span><span className="half dark"><Mini /></span></> : <Mini />}
          </span>
          <strong>{t === "system" ? "Match my device" : title(t)}</strong>
        </button>
      ))}
    </div>
  );
}

export function AccentChoice({ value, busy, pick }: { value: string; busy: boolean; pick: (v: string) => void }) {
  return (
    <div className="swatches" role="group" aria-label="Preset accents">
      {accentPresets.map((p) => (
        <button key={p.value} type="button" className="swatch" title={p.name} aria-label={p.name} aria-pressed={value === p.value} disabled={busy} style={{ background: p.value }} onClick={() => pick(p.value)} />
      ))}
    </div>
  );
}

const layouts: Record<View, [string, string]> = {
  simple: ["Simple", "One big button and the four switches that matter most"],
  full: ["Full", "Every switch, count, filter list and log"],
};
export function LayoutChoice({ value, pick }: { value: View; pick: (v: View) => void }) {
  return (
    <div className="choiceCards" role="group" aria-label="Layout">
      {(["simple", "full"] as const).map((v) => (
        <button type="button" key={v} className="choiceCard" aria-pressed={value === v} onClick={() => pick(v)}>
          <span className="miniSky"><Mini full={v === "full"} /></span>
          <strong>{layouts[v][0]}</strong>
          <small>{layouts[v][1]}</small>
        </button>
      ))}
    </div>
  );
}
