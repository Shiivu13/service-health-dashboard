// Raw JSON in, everything the API needs out. Used by the Node server and by
// the static (GitHub Pages) build, so both show exactly the same numbers.

import { cleanRecords } from './clean.js';
import { summarize } from './metrics/summary.js';
import { filterRows } from './metrics/aggregate.js';
import { isValidDate } from './lib/dates.js';

/** Clean the raw records once and index what the API needs. */
export function buildDataset(raw) {
  const { rows, issues, services, dates } = cleanRecords(raw);
  return {
    rows,
    issues,
    rawCount: raw.length,
    services: services.map((name) => ({ name, region: rows.find((r) => r.service === name)?.region ?? null })),
    dataRange: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
  };
}

/** Body of GET /api/meta */
export function metaResponse(data) {
  return {
    services: data.services,
    dataRange: data.dataRange,
    quality: { rawRows: data.rawCount, cleanRows: data.rows.length, issues: data.issues },
  };
}

/**
 * Check query parameters. Anything wrong is a 400 with a message, never a
 * silently empty page.
 * @param {URLSearchParams} params
 * @returns {{ filters: object } | { error: string }}
 */
export function parseFilters(params, data) {
  const service = params.get('service') || 'all';
  const from = params.get('from') || undefined;
  const to = params.get('to') || undefined;
  const q = (params.get('q') || '').slice(0, 100);

  if (service !== 'all' && !data.services.some((s) => s.name === service)) {
    return { error: `Unknown service "${service}".` };
  }
  for (const [name, value] of [['from', from], ['to', to]]) {
    if (value !== undefined && !isValidDate(value)) return { error: `${name} must be a real date as YYYY-MM-DD.` };
  }
  const { from: min, to: max } = data.dataRange;
  const [lo, hi] = from && to && from > to ? [to, from] : [from, to];
  if ((lo && lo > max) || (hi && hi < min)) {
    return { error: `No data between ${lo ?? min} and ${hi ?? max}. Data covers ${min} to ${max}.` };
  }
  return { filters: { service, from, to, q } };
}

/** Body of GET /api/summary */
export function summaryResponse(data, filters) {
  return summarize(data.rows, data.services, filters);
}

/** Body of GET /api/usage */
export function usageResponse(data, filters) {
  return filterRows(data.rows, filters);
}
