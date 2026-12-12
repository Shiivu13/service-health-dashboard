// "Is this service getting worse?"
//
// Always a whole week against the whole week before: weekend traffic is ~40%
// lower in this data, so "last 3 days vs the 3 before" would flag every
// Monday. Two full weeks have the same weekday mix.
//
// To change when alerts fire, edit THRESHOLDS. test/alerts.test.js has a case
// for each rule.

import { addDays } from '../lib/dates.js';
import { median } from '../lib/stats.js';
import { aggregate, filterRows } from './aggregate.js';

export const THRESHOLDS = {
  windowDays: 7,
  // Error rate: 1.5x last week AND at least 0.2 points higher, so a quiet
  // service going 0.01% -> 0.02% doesn't page anyone. 3x is critical.
  errorRateRatio: 1.5,
  errorRateMinDelta: 0.002,
  errorRateCriticalRatio: 3,
  // Typical p95: 1.25x and at least 20 ms higher. 2x is critical.
  p95Ratio: 1.25,
  p95MinDeltaMs: 20,
  p95CriticalRatio: 2,
  // Cost per request 1.25x: spend growing faster than traffic.
  costPerRequestRatio: 1.25,
  // "Since when" compares against the median of this many days at the start of the data.
  baselineDays: 14,
};

/** The `days` days ending at `end`, and the same number of days just before. */
export function compareWindows(end, days = THRESHOLDS.windowDays) {
  const currentFrom = addDays(end, -(days - 1));
  const previousTo = addDays(currentFrom, -1);
  return {
    days,
    current: { from: currentFrom, to: end },
    previous: { from: addDays(previousTo, -(days - 1)), to: previousTo },
  };
}

/**
 * First day from which a metric stayed above `ratio` x its early baseline,
 * all the way to `end`. null if it isn't above baseline on the last day.
 * @param {{date: string, value: number|null}[]} series  sorted by date
 */
function worseSince(series, end, ratio) {
  const points = series.filter((p) => p.date <= end && p.value != null);
  if (points.length <= THRESHOLDS.baselineDays) return null;
  const baseline = median(points.slice(0, THRESHOLDS.baselineDays).map((p) => p.value));
  if (!baseline) return null;

  let since = null;
  for (let i = points.length - 1; i >= THRESHOLDS.baselineDays; i--) {
    if (points[i].value <= baseline * ratio) break;
    since = points[i].date;
  }
  return since;
}

/**
 * Week ending `end` vs the week before, for ONE service. Pass all of that
 * service's rows (not just the selected range) so the previous week exists.
 * @returns {null | { level: 'critical'|'warning', reasons: object[], window: object }}
 */
export function detectAlert(serviceRows, end) {
  const T = THRESHOLDS;
  const window = compareWindows(end);
  const cur = aggregate(filterRows(serviceRows, window.current));
  const prev = aggregate(filterRows(serviceRows, window.previous));
  if (!cur.rows || !prev.rows) return null;

  const reasons = [];
  let level = null;
  const raise = (l) => { if (l === 'critical' || !level) level = l; };

  const errorRatio = prev.errorRate ? cur.errorRate / prev.errorRate : null;
  if (errorRatio != null && errorRatio >= T.errorRateRatio && cur.errorRate - prev.errorRate >= T.errorRateMinDelta) {
    raise(errorRatio >= T.errorRateCriticalRatio ? 'critical' : 'warning');
    const series = serviceRows.map((r) => ({ date: r.date, value: r.requests ? r.errors / r.requests : null }));
    reasons.push({ metric: 'errorRate', current: cur.errorRate, previous: prev.errorRate, ratio: errorRatio, since: worseSince(series, end, T.errorRateRatio) });
  }

  const p95Ratio = prev.p95Median ? cur.p95Median / prev.p95Median : null;
  if (p95Ratio != null && p95Ratio >= T.p95Ratio && cur.p95Median - prev.p95Median >= T.p95MinDeltaMs) {
    raise(p95Ratio >= T.p95CriticalRatio ? 'critical' : 'warning');
    const series = serviceRows.map((r) => ({ date: r.date, value: r.p95_ms }));
    reasons.push({ metric: 'p95', current: cur.p95Median, previous: prev.p95Median, ratio: p95Ratio, since: worseSince(series, end, T.p95Ratio) });
  }

  const costRatio = prev.costPerMillion ? cur.costPerMillion / prev.costPerMillion : null;
  if (costRatio != null && costRatio >= T.costPerRequestRatio) {
    raise('warning');
    reasons.push({ metric: 'costPerMillion', current: cur.costPerMillion, previous: prev.costPerMillion, ratio: costRatio, since: null });
  }

  return level ? { level, reasons, window } : null;
}
