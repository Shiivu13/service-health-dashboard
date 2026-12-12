// Builds everything the page draws for one set of filters. The API returns
// this object as-is from GET /api/summary.
//
//   summarize()
//     resolveRange()       clamp the requested dates to the data
//     buildKpis()          headline numbers, last N days vs the N before
//     buildServiceTable()  one row per service, worst first, plus alerts
//     daily()              per-day series for the charts

import { dateSpan } from '../lib/dates.js';
import { relativeChange } from '../lib/stats.js';
import { aggregate, filterRows, normalizedTotals } from './aggregate.js';
import { THRESHOLDS, compareWindows, detectAlert } from './alerts.js';

const STATUS_RANK = { critical: 0, warning: 1, ok: 2 };

/**
 * @param {import('../clean.js').Row[]} rows  cleaned rows, sorted by date
 * @param {{name: string, region: string|null}[]} services
 * @param {{service?: string, from?: string, to?: string, q?: string}} filters
 */
export function summarize(rows, services, { service = 'all', from, to, q = '' } = {}) {
  if (!rows.length) throw new Error('summarize() needs at least one row');

  const dataRange = { from: rows[0].date, to: rows[rows.length - 1].date };
  const range = resolveRange(from, to, dataRange);
  const single = service !== 'all';
  const windowDays = Math.min(THRESHOLDS.windowDays, dateSpan(range.from, range.to).length);
  const window = compareWindows(range.to, windowDays);

  const { table, alerts } = buildServiceTable(rows, services, range, window, q);

  return {
    filters: { service, ...range, q },
    dataRange,
    comparison: window,
    kpis: buildKpis(filterRows(rows, { service }), window, single ? 1 : services.length, single),
    alerts,
    services: table,
    daily: daily(filterRows(rows, { service, ...range }), dateSpan(range.from, range.to), single, single ? 1 : services.length),
  };
}

/** Clamp both ends into the data's range; swap if given backwards. */
export function resolveRange(from, to, dataRange) {
  const clamp = (d) => (d < dataRange.from ? dataRange.from : d > dataRange.to ? dataRange.to : d);
  let a = clamp(from || dataRange.from);
  let b = clamp(to || dataRange.to);
  if (a > b) [a, b] = [b, a];
  return { from: a, to: b };
}

/** Headline numbers for the selected service(s): last N days vs the N before. */
function buildKpis(selectedRows, window, servicesInView, single) {
  const curRows = filterRows(selectedRows, window.current);
  const prevRows = filterRows(selectedRows, window.previous);
  const cur = aggregate(curRows);
  const prev = aggregate(prevRows);
  // Spend and requests compare daily averages per service, so a missing day isn't read as a drop.
  const curN = normalizedTotals(curRows, window.days);
  const prevN = normalizedTotals(prevRows, window.days);
  const expected = servicesInView * window.days;

  return {
    errorRate: { current: cur.errorRate, previous: prev.errorRate, change: relativeChange(cur.errorRate, prev.errorRate) },
    p95: single ? { current: cur.p95Median, previous: prev.p95Median, change: relativeChange(cur.p95Median, prev.p95Median) } : null,
    spend: { current: cur.cost, previous: prev.cost, change: relativeChange(curN.cost, prevN.cost) },
    requests: { current: cur.requests, previous: prev.requests, change: relativeChange(curN.requests, prevN.requests) },
    // Service-days with a usable cost, out of how many there should be.
    coverage: {
      current: { rows: cur.rows - cur.costMissing, expected },
      previous: { rows: prev.rows - prev.costMissing, expected },
    },
  };
}

/**
 * One row per service for the table, worst first. Alerts are computed for
 * every service (search box does not hide an alert), the table is filtered by `q`.
 */
function buildServiceTable(rows, services, range, window, q) {
  const alerts = [];
  const needle = q.trim().toLowerCase();

  const table = services.map(({ name, region }) => {
    const all = filterRows(rows, { service: name });
    const inRange = filterRows(all, range);
    const curRows = filterRows(all, window.current);
    const prevRows = filterRows(all, window.previous);
    const cur = aggregate(curRows);
    const prev = aggregate(prevRows);
    const alert = detectAlert(all, range.to);
    if (alert) alerts.push({ service: name, region, ...alert });

    return {
      service: name,
      region,
      ...aggregate(inRange),
      errorRateChange: relativeChange(cur.errorRate, prev.errorRate),
      p95Change: relativeChange(cur.p95Median, prev.p95Median),
      costChange: relativeChange(normalizedTotals(curRows, window.days).cost, normalizedTotals(prevRows, window.days).cost),
      trend: daily(inRange, dateSpan(range.from, range.to), true).map((d) => d.errorRate),
      status: alert ? alert.level : 'ok',
    };
  });

  alerts.sort((a, b) => STATUS_RANK[a.level] - STATUS_RANK[b.level] || b.reasons.length - a.reasons.length);
  return {
    alerts,
    table: table
      .filter((s) => !needle || s.service.includes(needle) || (s.region || '').toLowerCase().includes(needle))
      .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || (b.errorRate ?? 0) - (a.errorRate ?? 0)),
  };
}

/**
 * One point per date across the selected service(s). A date with no rows
 * gets nulls so the chart draws a gap. p95 is only given for a single
 * service: a median of reports (~950 ms) and web-gateway (~45 ms) describes neither.
 */
export function daily(rows, dates, singleService, expected = 1) {
  const byDate = new Map(dates.map((d) => [d, []]));
  for (const r of rows) byDate.get(r.date)?.push(r);

  return dates.map((date) => {
    const dayRows = byDate.get(date);
    if (!dayRows.length) {
      return { date, requests: null, errors: null, errorRate: null, cost: null, costReporting: 0, expected, p95: null };
    }
    const a = aggregate(dayRows);
    return {
      date,
      requests: a.requests,
      errors: a.errors,
      errorRate: a.errorRate,
      cost: a.costMissing === dayRows.length ? null : a.cost,
      costReporting: dayRows.length - a.costMissing, // services this day's spend is built from
      expected,
      p95: singleService ? dayRows[0].p95_ms : null,
    };
  });
}
