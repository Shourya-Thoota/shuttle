export const levels = ["Low", "Medium", "Maximum"] as const;
export type AnalysisLevel = typeof levels[number];
export const thresholds: Record<AnalysisLevel, number> = { Low: 10, Medium: 7, Maximum: 5 };
export function isAnalysisLevel(value: unknown): value is AnalysisLevel {
  return levels.some(level => level === value);
}
