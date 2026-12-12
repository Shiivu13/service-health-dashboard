// The four headline numbers, and the note under them saying what was compared.

import { delta, esc, fmt } from '../format.js';

export function renderKpis(el, noteEl, summary) {
  const { kpis: k, alerts, filters, comparison: c } = summary;
  const single = filters.service !== 'all';
  const period = fmt.window(c.days);
  const vs = ` vs prior ${c.days === 1 ? 'day' : c.days + ' days'}`;
  const attention = alerts.length;

  const tiles = [
    {
      label: 'Services needing attention',
      value: String(attention),
      sub: attention ? alerts.map((a) => esc(a.service)).join(', ') : 'All within normal range',
    },
    { label: `Error rate, ${period}`, value: fmt.pct(k.errorRate.current), sub: delta(k.errorRate.change, { suffix: vs }) },
    single
      ? { label: `p95 latency, median day, ${period}`, value: fmt.ms(k.p95.current), sub: delta(k.p95.change, { suffix: vs }) }
      : { label: `Requests, ${period}`, value: fmt.count(k.requests.current), sub: delta(k.requests.change, { flatBelow: Infinity, suffix: vs }) },
    { label: `Spend, ${period}`, value: fmt.usd0(k.spend.current), sub: delta(k.spend.change, { suffix: vs }) },
  ];
  el.innerHTML = tiles
    .map((t) => `<div class="kpi"><div class="label">${t.label}</div><div class="value">${t.value}</div><div class="delta">${t.sub}</div></div>`)
    .join('');

  noteEl.textContent = comparisonNote(c, k.coverage);
}

/** "Last 7 days = Oct 24–Oct 30, compared with ..." plus a line if either week has gaps. */
function comparisonNote(c, coverage) {
  const range = (w) => (w.from === w.to ? fmt.date(w.from) : `${fmt.date(w.from)}–${fmt.date(w.to)}`);
  const head = `${fmt.window(c.days).replace(/^l/, 'L')} = ${range(c.current)}, compared with ${range(c.previous)}.`;

  const gaps = [['this period', coverage.current], ['the prior period', coverage.previous]]
    .filter(([, x]) => x.rows < x.expected)
    .map(([name, x]) => `${name} is missing ${x.expected - x.rows}`);
  if (!gaps.length) return head;
  return `${head} Spend and request changes use each service's daily average, because ${gaps.join(' and ')} service-day(s) of usable cost data (see Data checks).`;
}
