import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanRecords } from '../src/clean.js';
import { issueTypes, loadRawData, record } from './helpers.js';

test('clean rows pass through and come out sorted by date, then service', () => {
  const { rows, issues } = cleanRecords([
    record({ date: '2026-10-02', service: 'b' }),
    record({ date: '2026-10-01', service: 'b' }),
    record({ date: '2026-10-01', service: 'a' }),
    record({ date: '2026-10-02', service: 'a' }),
  ]);
  assert.deepEqual(rows.map((r) => `${r.date} ${r.service}`), ['2026-10-01 a', '2026-10-01 b', '2026-10-02 a', '2026-10-02 b']);
  assert.deepEqual(issueTypes(issues), ['out_of_order']); // row 1 is before row 0's date
});

test('service names are trimmed and lower-cased', () => {
  const { rows, issues } = cleanRecords([record({ service: '  Payments-API ' })]);
  assert.equal(rows[0].service, 'payments-api');
  assert.deepEqual(issueTypes(issues), ['service_renamed']);
});

test('null p95 stays null, never 0', () => {
  const { rows, issues } = cleanRecords([record({ p95_ms: null })]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].p95_ms, null);
  assert.deepEqual(issueTypes(issues), ['missing_p95']);
});

test('negative cost is blanked, not subtracted from spend', () => {
  const { rows, issues } = cleanRecords([record({ cost_usd: -130.28 })]);
  assert.equal(rows[0].cost_usd, null);
  assert.deepEqual(issueTypes(issues), ['negative_cost']);
});

test('missing cost is blanked', () => {
  const { rows, issues } = cleanRecords([record({ cost_usd: undefined })]);
  assert.equal(rows[0].cost_usd, null);
  assert.deepEqual(issueTypes(issues), ['missing_cost']);
});

test('exact duplicates are counted once', () => {
  const { rows, issues } = cleanRecords([record(), record()]);
  assert.equal(rows.length, 1);
  assert.deepEqual(issueTypes(issues), ['duplicate_row']);
});

test('a conflicting row loses to the original, and the likely owner is named', () => {
  const input = [];
  for (const date of ['2026-10-01', '2026-10-02', '2026-10-03']) {
    input.push(record({ date, service: 'payments', requests: 1000 }));
    if (date !== '2026-10-02') input.push(record({ date, service: 'gateway', requests: 9000 }));
  }
  // Gateway-sized numbers filed under a mis-cased payments name, on the day gateway is missing.
  input.push(record({ date: '2026-10-02', service: 'Payments', requests: 9100 }));

  const { rows, issues } = cleanRecords(input);
  assert.equal(rows.find((r) => r.date === '2026-10-02' && r.service === 'payments').requests, 1000);
  assert.equal(issues.find((i) => i.type === 'conflicting_row').likelyService, 'gateway');
  assert.ok(issues.some((i) => i.type === 'missing_day' && i.service === 'gateway' && i.date === '2026-10-02'));
  assert.equal(rows.length, 5);
});

test('a conflicting row that fits no missing service gets no guess', () => {
  const { issues } = cleanRecords([record({ requests: 1000 }), record({ service: 'API', requests: 50 })]);
  assert.equal(issues.find((i) => i.type === 'conflicting_row').likelyService, null);
});

test('rows that cannot be trusted are dropped, each with a reason', () => {
  const { rows, issues } = cleanRecords([
    record({ date: '2026-02-30' }),
    record({ date: 'yesterday' }),
    record({ service: '' }),
    record({ requests: -5 }),
    record({ requests: '1000' }),
    record({ errors: 2000 }),
    null,
  ]);
  assert.equal(rows.length, 0);
  assert.deepEqual(issueTypes(issues), [
    'invalid_date', 'invalid_date', 'invalid_errors', 'invalid_record',
    'invalid_requests', 'invalid_requests', 'missing_service',
  ]);
});

test('an empty file gives no rows and no crash', () => {
  assert.deepEqual(cleanRecords([]), { rows: [], issues: [], services: [], dates: [] });
});

test('input that is not an array is rejected', () => {
  assert.throws(() => cleanRecords({ rows: [] }), TypeError);
});

test('the shipped data file: every rough edge we know about is caught', () => {
  const raw = loadRawData();
  const { rows, issues, services, dates } = cleanRecords(raw);

  assert.equal(raw.length, 241);
  assert.equal(rows.length, 239); // minus the duplicate and the conflicting Payments-API row
  assert.equal(services.length, 8);
  assert.equal(dates.length, 30);
  assert.deepEqual(issueTypes(issues), [
    'conflicting_row', 'duplicate_row', 'missing_day', 'missing_p95', 'missing_p95',
    'negative_cost', 'out_of_order', 'service_renamed',
  ]);
  assert.ok(rows.every((r) => r.cost_usd == null || r.cost_usd >= 0));
  const keys = rows.map((r) => `${r.date}|${r.service}`);
  assert.equal(new Set(keys).size, keys.length, 'one row per service per day');
  assert.equal(issues.find((i) => i.type === 'conflicting_row').likelyService, 'web-gateway');
});
