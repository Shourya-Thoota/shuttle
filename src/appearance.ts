export const fonts = {
  Original: "",
  System: "system-ui, sans-serif",
  Georgia: "Georgia, serif",
  "New York": '"New York", "Iowan Old Style", Georgia, serif',
  Helvetica: '"Helvetica Neue", Arial, sans-serif',
  Monospace: "ui-monospace, Menlo, monospace",
};
export type Appearance = {
  theme: "Auto" | "Light" | "Dark";
  font: keyof typeof fonts;
  size: number;
};
export const defaults: Appearance = {
  theme: "Auto",
  font: "Original",
  size: 100,
};
