// Small number helpers shared by the cleaner and the metrics.

/** Median of the non-null numbers, or null if there are none. */
export function median(values) {
  const xs = values.filter((n) => n != null).sort((a, b) => a - b);
  if (!xs.length) return null;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

/** Relative change: 0.25 means +25%. null when it can't be computed. */
export function relativeChange(current, previous) {
  if (current == null || previous == null || previous === 0) return null;
  return current / previous - 1;
}

export function sum(values) {
  return values.reduce((total, v) => total + v, 0);
}
