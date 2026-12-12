// Page entry point. Owns the filter state, keeps it in the URL, and asks each
// view to draw itself. Views live in js/views/, one file per section.

import { getMeta, getSummary } from './api.js';
import { esc, fmt } from './format.js';
import { renderAttention } from './views/attention.js';
import { renderKpis } from './views/kpis.js';
import { renderCharts } from './views/charts.js';
import { renderTable } from './views/table.js';
import { renderQuality } from './views/quality.js';
import { renderHero } from './views/hero.js';
import { initThemeToggle } from './theme.js';

const $ = (id) => document.getElementById(id);
const SEARCH_DEBOUNCE_MS = 200;

const EMPTY_FILTERS = { service: 'all', from: '', to: '', q: '' };
let meta = null;
let state = { ...EMPTY_FILTERS };
let requestId = 0; // only the newest response is drawn

// ---------- filters <-> URL <-> form ----------

function readUrl() {
  const p = new URLSearchParams(location.search);
  return { service: p.get('service') || 'all', from: p.get('from') || '', to: p.get('to') || '', q: p.get('q') || '' };
}

function writeUrl() {
  const p = new URLSearchParams();
  if (state.service !== 'all') p.set('service', state.service);
  if (state.from && state.from !== meta.dataRange.from) p.set('from', state.from);
  if (state.to && state.to !== meta.dataRange.to) p.set('to', state.to);
  if (state.q) p.set('q', state.q);
  history.replaceState(null, '', p.toString() ? '?' + p : location.pathname);
}

function syncForm() {
  $('f-service').value = state.service;
  $('f-from').value = state.from || meta.dataRange.from;
  $('f-to').value = state.to || meta.dataRange.to;
  if ($('f-q').value !== state.q) $('f-q').value = state.q;
}

function setFilters(patch) {
  state = { ...state, ...patch };
  syncForm();
  writeUrl();
  load();
}

// ---------- load & draw ----------

async function load() {
  const id = ++requestId;
  const params = new URLSearchParams({ service: state.service, q: state.q });
  if (state.from) params.set('from', state.from);
  if (state.to) params.set('to', state.to);
  try {
    const summary = await getSummary(params);
    if (id !== requestId) return;
    // The server may clamp or swap dates; show what was actually used.
    state = { ...state, from: summary.filters.from, to: summary.filters.to };
    syncForm();
    writeUrl();
    draw(summary);
  } catch (err) {
    if (id === requestId) showError(err.message);
  }
}

function draw(summary) {
  const { filters } = summary;
  const pick = (service) => setFilters({ service });

  renderHero({ headlineEl: $('headline'), subtitleEl: $('subtitle') }, summary, meta.services.length);
  $('table-range').textContent = `totals for ${fmt.date(filters.from)} – ${fmt.date(filters.to)}`;

  renderAttention($('attention'), summary, pick);
  renderKpis($('kpis'), $('comparison-note'), summary);
  renderCharts($('chart-a'), $('chart-b'), summary, $('tooltip'));
  renderTable($('services').querySelector('tbody'), summary, pick);
}

function showError(message) {
  $('attention').innerHTML = `<p class="error-banner" role="alert">Could not load data: ${esc(message)}</p>`;
}

// ---------- start ----------

async function init() {
  initThemeToggle($('theme-toggle'));
  const { mode, meta: m } = await getMeta();
  meta = m;
  if (!meta.dataRange) throw new Error('The data file has no usable rows.');

  const select = $('f-service');
  for (const s of meta.services) select.add(new Option(`${s.name} (${s.region})`, s.name));
  for (const id of ['f-from', 'f-to']) {
    $(id).min = meta.dataRange.from;
    $(id).max = meta.dataRange.to;
  }
  if (mode === 'static') $('mode-note').hidden = false;

  state = readUrl();
  if (!meta.services.some((s) => s.name === state.service)) state.service = 'all';
  syncForm();
  renderQuality({ summaryEl: $('quality-summary'), listEl: $('quality-list'), linkEl: $('quality-link') }, meta.quality);

  select.addEventListener('change', () => setFilters({ service: select.value }));
  $('f-from').addEventListener('change', (e) => setFilters({ from: e.target.value }));
  $('f-to').addEventListener('change', (e) => setFilters({ to: e.target.value }));
  let timer;
  $('f-q').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => setFilters({ q: e.target.value }), SEARCH_DEBOUNCE_MS);
  });
  $('f-reset').addEventListener('click', () => setFilters({ ...EMPTY_FILTERS }));
  $('filters').addEventListener('submit', (e) => e.preventDefault());

  load();
}

init().catch((err) => {
  $('headline').textContent = 'Could not load data.';
  showError(err.message);
});
