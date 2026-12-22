/**
 * Colour levels for the contributions graph, scaled to the person's own range rather than
 * fixed counts: busy days of 35-91 would otherwise all be the darkest colour.
 *
 * Days with contributions are split into quartiles of their own counts, so each of
 * levels 1-4 covers about a quarter of active days. A few huge outlier days don't
 * stretch the scale the way a max-based scale would.
 */
export function contributionThresholds(counts: number[]): [number, number, number] {
  const active = counts.filter((count) => count > 0).sort((a, b) => a - b)
  if (active.length === 0) return [1, 1, 1]
  const at = (q: number) => active[Math.min(active.length - 1, Math.floor(q * active.length))]!
  return [at(0.25), at(0.5), at(0.75)]
}

/** 0 for no contributions, then 1-4 by the thresholds from `contributionThresholds`. */
export function contributionLevel(count: number, [t1, t2, t3]: [number, number, number]): number {
  if (count <= 0) return 0
  if (count <= t1) return 1
  if (count <= t2) return 2
  if (count <= t3) return 3
  return 4
}
