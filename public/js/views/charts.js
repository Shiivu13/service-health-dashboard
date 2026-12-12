// The two charts. Left: error rate. Right: p95 for one service, spend for all.

import { fmt } from '../format.js';
import { lineChart } from '../chart.js';
import { alertSince } from './attention.js';

export function renderCharts(figLeft, figRight, summary, tooltip) {
  const { filters, daily, alerts } = summary;
  const single = filters.service !== 'all';
  const who = single ? filters.service : 'all services';
  const since = single ? alertSince(alerts.find((a) => a.service === filters.service)) : null;

  lineChart(figLeft, {
    title: 'Error rate by day',
    note: who,
    points: daily.map((d) => ({ date: d.date, value: d.errorRate })),
    axisFormat: (v) => (v * 100).toFixed(v < 0.01 ? 2 : 1) + '%',
    tip: (p) => `${fmt.day(p.date)} · ${fmt.pct(p.value)} errors`,
    marker: since,
  }, tooltip);

  if (single) {
    lineChart(figRight, {
      title: 'p95 latency by day',
      note: who,
      points: daily.map((d) => ({ date: d.date, value: d.p95 })),
      axisFormat: (v) => Math.round(v) + ' ms',
      tip: (p) => `${fmt.day(p.date)} · ${fmt.ms(p.value)}`,
      marker: since,
    }, tooltip);
  } else {
    lineChart(figRight, {
      title: 'Spend by day',
      note: who,
      points: daily.map((d) => ({ date: d.date, value: d.cost, reporting: d.costReporting, expected: d.expected })),
      axisFormat: (v) => '$' + Math.round(v).toLocaleString('en-US'),
      tip: (p) => `${fmt.day(p.date)} · ${fmt.usd(p.value)}` +
        (p.reporting < p.expected ? ` (only ${p.reporting} of ${p.expected} services have a cost)` : ''),
    }, tooltip);
  }
}
