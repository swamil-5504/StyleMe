export const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));
export const round1 = (v: number) => Math.round(v * 10) / 10;
export const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

/** Deterministic, stable ordering for ties. */
export const byScoreThenId = <T extends { score: number; id: string }>(a: T, b: T) =>
  b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function weightedMean(pairs: readonly [value: number, weight: number][]): number {
  const w = pairs.reduce((s, [, wt]) => s + wt, 0);
  return w ? pairs.reduce((s, [v, wt]) => s + v * wt, 0) / w : 0;
}
