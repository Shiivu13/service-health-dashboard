// Totals over a set of cleaned rows. Pure functions, no I/O.

import { median, sum } from '../lib/stats.js';

/** Rows for one service (or 'all') between two dates, both included. */
export function filterRows(rows, { service, from, to } = {}) {
  return rows.filter(
    (r) =>
      (!service || service === 'all' || r.service === service) &&
      (!from || r.date >= from) &&
      (!to || r.date <= to),
  );
}

/**
 * Totals for any set of rows.
 * - errorRate is total errors / total requests (not an average of daily rates)
 * - cost skips null costs; costMissing says how many were skipped
 * - p95Median is the median of daily p95 values (true percentiles can't be
 *   rebuilt from daily p95s, so this is a summary, and labelled as one)
 */
export function aggregate(rows) {
  const requests = sum(rows.map((r) => r.requests));
  const errors = sum(rows.map((r) => r.errors));
  const costed = rows.filter((r) => r.cost_usd != null);
  const cost = sum(costed.map((r) => r.cost_usd));
  return {
    rows: rows.length,
    requests,
    errors,
    errorRate: requests ? errors / requests : null,
    cost: Math.round(cost * 100) / 100,
    costMissing: rows.length - costed.length,
    costPerMillion: requests ? (cost / requests) * 1e6 : null,
    p95Median: median(rows.map((r) => r.p95_ms)),
  };
}

/**
 * Spend and traffic over `days` days as if every service had reported every
 * day: each service's daily average x days. Used for week-over-week change.
 * Without it a missing row (web-gateway on Oct 19) makes that week look
 * ~$150 cheaper and the next week look like a jump.
 */
export function normalizedTotals(rows, days) {
  const byService = new Map();
  for (const r of rows) {
    if (!byService.has(r.service)) byService.set(r.service, []);
    byService.get(r.service).push(r);
  }
  let cost = 0;
  let requests = 0;
  for (const list of byService.values()) {
    const costed = list.filter((r) => r.cost_usd != null);
    if (costed.length) cost += (sum(costed.map((r) => r.cost_usd)) / costed.length) * days;
    requests += (sum(list.map((r) => r.requests)) / list.length) * days;
  }
  return { cost, requests };
}
