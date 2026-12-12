// Turns the raw usage export into rows the dashboard can trust, and keeps a
// log of every change so the page can show what was fixed and why.
//
// cleanRecords() runs these steps in order. Each step is its own function
// below, and each rule has a test in test/clean.test.js.
//
//   1. checkRecord          one record at a time: drop what can't be trusted,
//                           blank what is unusable, normalise service names
//   2. resolveSameDayRows   one row per service per day (duplicates, conflicts)
//   3. findMissingDays      a service with no row on a day the data covers
//   4. explainConflicts     say where a quarantined row probably belongs
//   5. findOutOfOrderRows   report rows filed before an earlier date

import { isValidDate, dateSpan } from './lib/dates.js';
import { median } from './lib/stats.js';

/**
 * @typedef {object} Row  One service on one day, after cleaning.
 * @property {string} date       'YYYY-MM-DD'
 * @property {string} service    lower-case name
 * @property {string|null} region
 * @property {number} requests   whole number >= 0
 * @property {number} errors     whole number, 0..requests
 * @property {number|null} p95_ms   null when missing or invalid
 * @property {number|null} cost_usd null when missing or negative
 *
 * @typedef {object} Issue  One thing the cleaner noticed.
 * @property {string} type     e.g. 'negative_cost', 'duplicate_row'
 * @property {'dropped'|'nulled'|'adjusted'|'reported'} action
 * @property {string|null} date
 * @property {string|null} service
 * @property {string} message  plain-English explanation shown on the page
 */

/** A quarantined row "looks like" a service if its requests are within this share of that service's median. */
const LOOKALIKE_TOLERANCE = 0.25;

function normalizeService(name) {
  return typeof name === 'string' ? name.trim().toLowerCase() : '';
}

const isCount = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isUsableNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const rowKey = (r) => `${r.date}|${r.service}`;

/**
 * @param {unknown[]} raw  parsed JSON from the export
 * @returns {{ rows: Row[], issues: Issue[], services: string[], dates: string[] }}
 */
export function cleanRecords(raw) {
  if (!Array.isArray(raw)) throw new TypeError('usage data must be a JSON array');

  const issues = [];
  const log = (type, action, where, message, extra = {}) =>
    issues.push({ type, action, date: where?.date ?? null, service: where?.service ?? null, message, ...extra });

  const candidates = raw.map((rec, index) => checkRecord(rec, index, log)).filter(Boolean);
  const { rows, extras } = resolveSameDayRows(candidates, log);
  const services = [...new Set(rows.map((r) => r.service))].sort();
  const dates = rows.length ? dateSpan(rows[0].date, rows[rows.length - 1].date) : [];
  const missing = findMissingDays(rows, services, dates);

  explainConflicts(extras, rows, services, missing, log);
  for (const m of missing) {
    log('missing_day', 'reported', m, `No row for ${m.service} on ${m.date}; charts show a gap and totals cover one day fewer.`);
  }
  findOutOfOrderRows(raw, log);

  return { rows, issues, services, dates };
}

// ---------------------------------------------------------------------------
// Step 1: one record at a time.
// Returns { row, index, canonical } or null if the record is dropped.

function checkRecord(rec, index, log) {
  if (!rec || typeof rec !== 'object') {
    log('invalid_record', 'dropped', null, `Item ${index} is not an object.`, { index });
    return null;
  }
  if (!isValidDate(rec.date)) {
    log('invalid_date', 'dropped', rec, `Date "${rec.date}" is not a real YYYY-MM-DD date.`, { index });
    return null;
  }
  const service = normalizeService(rec.service);
  if (!service) {
    log('missing_service', 'dropped', rec, 'Row has no service name.', { index });
    return null;
  }
  if (!isCount(rec.requests)) {
    log('invalid_requests', 'dropped', rec, `requests is ${JSON.stringify(rec.requests)}, expected a whole number >= 0.`, { index });
    return null;
  }
  if (!isCount(rec.errors) || rec.errors > rec.requests) {
    log('invalid_errors', 'dropped', rec, `errors is ${JSON.stringify(rec.errors)} for ${rec.requests} requests.`, { index });
    return null;
  }

  /** @type {Row} */
  const row = {
    date: rec.date,
    service,
    region: typeof rec.region === 'string' ? rec.region.trim() : null,
    requests: rec.requests,
    errors: rec.errors,
    p95_ms: rec.p95_ms,
    cost_usd: rec.cost_usd,
  };

  if (!isUsableNumber(row.p95_ms) || row.p95_ms < 0) {
    log('missing_p95', 'nulled', row, `p95_ms is ${JSON.stringify(rec.p95_ms)}; latency for this day is left blank.`, { index });
    row.p95_ms = null;
  }
  if (!isUsableNumber(row.cost_usd)) {
    log('missing_cost', 'nulled', row, `cost_usd is ${JSON.stringify(rec.cost_usd)}; left out of spend totals.`, { index });
    row.cost_usd = null;
  } else if (row.cost_usd < 0) {
    log('negative_cost', 'nulled', row,
      `cost_usd is ${rec.cost_usd}. A daily cost can't be negative (sign error or a credit booked as usage), so it is left out of spend totals rather than subtracted.`,
      { index });
    row.cost_usd = null;
  }
  if (service !== rec.service) {
    log('service_renamed', 'adjusted', row, `Service "${rec.service}" normalised to "${service}".`, { index, original: rec.service });
  }

  return { row, index, canonical: service === rec.service };
}

// ---------------------------------------------------------------------------
// Step 2: one row per service per day.
// Exact copies collapse to one. If different rows remain, the one whose name
// needed no fixing wins (then file order); the rest are returned as `extras`.

function resolveSameDayRows(candidates, log) {
  const groups = new Map();
  for (const c of candidates) {
    const key = rowKey(c.row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }

  const rows = [];
  const extras = [];
  for (const group of groups.values()) {
    const distinct = [];
    for (const c of group) {
      const same = distinct.some((d) => JSON.stringify(d.row) === JSON.stringify(c.row));
      if (same) log('duplicate_row', 'dropped', c.row, 'Exact copy of another row for the same day; counted once.', { index: c.index });
      else distinct.push(c);
    }
    distinct.sort((a, b) => Number(b.canonical) - Number(a.canonical) || a.index - b.index);
    rows.push(distinct[0].row);
    extras.push(...distinct.slice(1));
  }

  rows.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  return { rows, extras };
}

// ---------------------------------------------------------------------------
// Step 3: gaps.

function findMissingDays(rows, services, dates) {
  const have = new Set(rows.map(rowKey));
  return services.flatMap((service) => dates.filter((date) => !have.has(`${date}|${service}`)).map((date) => ({ date, service })));
}

// ---------------------------------------------------------------------------
// Step 4: for each quarantined row, check if its numbers fit a service that
// has no row that day. This is only a hint on the page; nothing is moved.

function explainConflicts(extras, rows, services, missing, log) {
  const typicalRequests = new Map(services.map((s) => [s, median(rows.filter((r) => r.service === s).map((r) => r.requests))]));

  for (const { row, index } of extras) {
    const kept = rows.find((r) => r.date === row.date && r.service === row.service);
    const likely = missing
      .filter((m) => m.date === row.date)
      .map((m) => m.service)
      .find((s) => Math.abs(row.requests - typicalRequests.get(s)) / typicalRequests.get(s) <= LOOKALIKE_TOLERANCE);
    const n = (x) => x.toLocaleString('en-US');
    log('conflicting_row', 'dropped', row,
      `A second, different ${row.service} row for ${row.date} (${n(row.requests)} requests vs ${n(kept.requests)}). Kept the original; left this one out.` +
        (likely ? ` Its numbers look like ${likely}, which has no row that day.` : ''),
      { index, likelyService: likely ?? null });
  }
}

// ---------------------------------------------------------------------------
// Step 5: file order. Already fixed by the sort in step 2; this only reports it.

function findOutOfOrderRows(raw, log) {
  for (let i = 1; i < raw.length; i++) {
    const cur = raw[i]?.date;
    const prev = raw[i - 1]?.date;
    if (isValidDate(cur) && isValidDate(prev) && cur < prev) {
      log('out_of_order', 'adjusted', { date: cur, service: normalizeService(raw[i].service) },
        `Row ${i} (${cur}) appears after ${prev}; rows are sorted by date.`, { index: i });
    }
  }
}
