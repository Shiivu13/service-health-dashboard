import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregate, normalizedTotals } from '../src/metrics/aggregate.js';
import { detectAlert } from '../src/metrics/alerts.js';
import { resolveRange, summarize } from '../src/metrics/summary.js';
import { buildDataset } from '../src/dataset.js';
import { loadRawData, steadySeries } from './helpers.js';

const real = buildDataset(loadRawData());
const summary = (filters) => summarize(real.rows, real.services, filters);

// ---------- aggregate ----------

test('error rate is total errors / total requests; nulls are skipped', () => {
  const a = aggregate([
    { requests: 1000, errors: 10, p95_ms: 100, cost_usd: 5 },
    { requests: 3000, errors: 10, p95_ms: null, cost_usd: null },
  ]);
  assert.equal(a.errorRate, 20 / 4000); // not the mean of 1% and 0.33%
  assert.equal(a.cost, 5);
  assert.equal(a.costMissing, 1);
  assert.equal(a.p95Median, 100);
});

test('a missing day does not look like a spend change', () => {
  const week = steadySeries('s').slice(0, 7);
  const withGap = week.filter((r) => r.date !== '2026-10-03');
  assert.equal(normalizedTotals(week, 7).cost, normalizedTotals(withGap, 7).cost);
});

// ---------- alerts ----------

test('a steady service raises no alert', () => {
  assert.equal(detectAlert(steadySeries('s'), '2026-10-28'), null);
});

test('error rate 4x in the last week is critical, and we find the day it started', () => {
  const rows = steadySeries('s', (i, r) => { if (i >= 21) r.errors = 200; }); // from Oct 22
  const alert = detectAlert(rows, '2026-10-28');
  assert.equal(alert.level, 'critical');
  assert.equal(alert.reasons.find((x) => x.metric === 'errorRate').since, '2026-10-22');
});

test('a tiny absolute rise on a near-zero error rate is ignored', () => {
  const rows = steadySeries('s', (i, r) => { r.errors = i >= 21 ? 2 : 1; }); // 0.01% -> 0.02%
  assert.equal(detectAlert(rows, '2026-10-28'), null);
});

test('latency up 30% is a warning, nothing else', () => {
  const rows = steadySeries('s', (i, r) => { if (i >= 21) r.p95_ms = 130; });
  const alert = detectAlert(rows, '2026-10-28');
  assert.equal(alert.level, 'warning');
  assert.deepEqual(alert.reasons.map((x) => x.metric), ['p95']);
});

test('cost per request up 30% with flat traffic is a warning', () => {
  const rows = steadySeries('s', (i, r) => { if (i >= 21) r.cost_usd = 13; });
  assert.deepEqual(detectAlert(rows, '2026-10-28').reasons.map((x) => x.metric), ['costPerMillion']);
});

// ---------- date range ----------

test('requested dates are clamped to the data, and swapped if backwards', () => {
  const data = { from: '2026-10-01', to: '2026-10-30' };
  assert.deepEqual(resolveRange(undefined, undefined, data), data);
  assert.deepEqual(resolveRange('2026-09-01', '2026-12-01', data), data);
  assert.deepEqual(resolveRange('2026-10-20', '2026-10-05', data), { from: '2026-10-05', to: '2026-10-20' });
  // Regression: one end before the data used to produce a range in 2025.
  assert.deepEqual(resolveRange('2025-01-01', '2026-10-05', data), { from: '2026-10-01', to: '2026-10-05' });
});

test('a one-day range compares one day with the day before, and says so', () => {
  const s = summary({ from: '2026-10-30', to: '2026-10-30' });
  assert.equal(s.comparison.days, 1);
  assert.deepEqual(s.comparison.previous, { from: '2026-10-29', to: '2026-10-29' });
});

// ---------- the real data ----------

test('real data: search is flagged, and only search', () => {
  const s = summary({});
  assert.deepEqual(s.alerts.map((a) => [a.service, a.level]), [['search', 'critical']]);
  assert.equal(s.services[0].service, 'search');
  assert.equal(s.alerts[0].reasons[0].since, '2026-10-21');
});

test('real data: web-gateway\'s missing Oct 19 does not read as a spend jump', () => {
  const gateway = summary({}).services.find((x) => x.service === 'web-gateway');
  assert.ok(Math.abs(gateway.costChange) < 0.1, `costChange was ${gateway.costChange}`);
});

test('real data: nothing is flagged before the slowdown began', () => {
  assert.equal(summary({ to: '2026-10-20' }).alerts.length, 0);
});

test('real data: service, date range and search filters', () => {
  const one = summary({ service: 'ledger', from: '2026-10-10', to: '2026-10-16' });
  assert.equal(one.daily.length, 7);
  assert.ok(one.daily.every((d) => d.requests > 0));
  assert.ok(one.kpis.p95.current > 0);
  assert.equal(summary({}).kpis.p95, null, 'no blended p95 across services');
  assert.deepEqual(summary({ q: 'eu-west' }).services.map((x) => x.service), ['reports']);
  assert.equal(summary({ q: 'eu-west' }).alerts.length, 1, 'search box never hides an alert');
});
