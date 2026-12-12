import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../src/server/app.js';
import { buildDataset } from '../src/dataset.js';
import { loadRawData } from './helpers.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

/** Start a server on a free port; returns get(path) -> { status, body }. */
async function start(t, data) {
  const server = createServer(data, { publicDir });
  await new Promise((resolve) => server.listen(0, resolve));
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}`;
  return async (p, init) => {
    const res = await fetch(base + p, init);
    const isJson = res.headers.get('content-type')?.includes('json');
    return { status: res.status, body: isJson ? await res.json() : await res.text(), headers: res.headers };
  };
}

test('API: happy paths', async (t) => {
  const get = await start(t, buildDataset(loadRawData()));

  const meta = await get('/api/meta');
  assert.equal(meta.status, 200);
  assert.equal(meta.body.services.length, 8);
  assert.deepEqual(meta.body.dataRange, { from: '2026-10-01', to: '2026-10-30' });
  assert.equal(meta.body.quality.issues.length, 8);

  const summary = await get('/api/summary?service=search');
  assert.equal(summary.status, 200);
  assert.equal(summary.body.alerts[0].service, 'search');
  assert.equal(summary.body.daily.length, 30);

  const usage = await get('/api/usage?service=ledger&from=2026-10-01&to=2026-10-07');
  assert.equal(usage.body.length, 7);

  const page = await get('/');
  assert.equal(page.status, 200);
  assert.match(page.body, /<script type="module" src="js\/main.js">/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
});

test('API: bad input is a clear 4xx, never a silent empty page', async (t) => {
  const get = await start(t, buildDataset(loadRawData()));

  assert.equal((await get('/api/summary?service=nope')).status, 400);
  assert.equal((await get('/api/summary?service=SEARCH')).status, 400);
  assert.equal((await get('/api/summary?from=10/01/2026')).status, 400);
  assert.equal((await get('/api/summary?from=2026-02-30')).status, 400);
  const outside = await get('/api/summary?from=2025-01-01&to=2025-02-01');
  assert.equal(outside.status, 400);
  assert.match(outside.body.error, /Data covers 2026-10-01 to 2026-10-30/);
  assert.equal((await get('/api/summary?from=2027-01-01')).status, 400);
  assert.equal((await get('/api/nothing')).status, 404);
  assert.equal((await get('/api/meta', { method: 'POST' })).status, 405);
});

test('static files: nothing outside public/ is reachable', async (t) => {
  const get = await start(t, buildDataset(loadRawData()));
  for (const p of ['/../server.js', '/%2e%2e/server.js', '/..%5cserver.js', '/%E0%A4%A', '/js/../../package.json']) {
    assert.equal((await get(p)).status, 404, p);
  }
});

test('an empty data file gives a clear 503, not a crash', async (t) => {
  const get = await start(t, buildDataset([]));
  assert.equal((await get('/api/meta')).body.dataRange, null);
  assert.equal((await get('/api/summary')).status, 503);
});

test('an unexpected error is a 500 and the server keeps running', async (t) => {
  const broken = { ...buildDataset(loadRawData()), services: null }; // makes summarize() throw
  const original = console.error;
  console.error = () => {}; // keep test output clean
  t.after(() => { console.error = original; });

  const get = await start(t, broken);
  assert.equal((await get('/api/summary')).status, 500);
  assert.equal((await get('/api/meta')).status, 200, 'still serving after the failure');
});
