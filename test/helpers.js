// Shared test fixtures.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dateSpan } from '../src/lib/dates.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The real data file shipped with the project. */
export function loadRawData() {
  return JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'service-usage.json'), 'utf8'));
}

/** One valid raw record; override any field. */
export const record = (over = {}) => ({
  date: '2026-10-01', service: 'api', region: 'eu-west-1',
  requests: 1000, errors: 10, p95_ms: 100, cost_usd: 5, ...over,
});

/** 28 days (Oct 1-28) of a steady service; tweak(dayIndex, row) changes chosen days. */
export function steadySeries(service, tweak = () => {}) {
  return dateSpan('2026-10-01', '2026-10-28').map((date, i) => {
    const row = { date, service, region: 'x', requests: 10000, errors: 50, p95_ms: 100, cost_usd: 10 };
    tweak(i, row);
    return row;
  });
}

export const issueTypes = (issues) => issues.map((i) => i.type).sort();
