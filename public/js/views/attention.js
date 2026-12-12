// The "needs attention" box at the top: one card per service that got worse.

import { esc, fmt } from '../format.js';

const REASON_TEXT = {
  errorRate: (r) => `Error rate ${fmt.pct(r.current)} this week, was ${fmt.pct(r.previous)} (${r.ratio.toFixed(1)}×).`,
  p95: (r) => `p95 latency ${fmt.ms(r.current)} on a typical day, was ${fmt.ms(r.previous)} (${r.ratio.toFixed(1)}×).`,
  costPerMillion: (r) => `Cost per 1M requests ${fmt.usd0(r.current)}, was ${fmt.usd0(r.previous)}: spend is growing faster than traffic.`,
};

/** Earliest "since" date across an alert's reasons, or undefined. */
export function alertSince(alert) {
  return alert?.reasons.map((r) => r.since).filter(Boolean).sort()[0];
}

/**
 * @param {HTMLElement} el
 * @param {object} summary            GET /api/summary body
 * @param {(service: string) => void} onPick
 */
export function renderAttention(el, summary, onPick) {
  const { alerts, filters } = summary;
  if (!alerts.length) {
    el.innerHTML = `<div class="all-clear"><span class="badge ok">OK</span> Nothing got worse in the week to ${fmt.date(filters.to)} compared with the week before.</div>`;
    return;
  }

  el.innerHTML = alerts.map((a) => {
    const since = alertSince(a);
    const viewing = filters.service === a.service;
    return `<article class="alert ${a.level}">
      <span class="badge ${a.level}">${a.level === 'critical' ? 'Critical' : 'Warning'}</span>
      <div>
        <h3>${esc(a.service)} is getting worse${since ? ` — since ${fmt.day(since)}` : ''}</h3>
        <ul>${a.reasons.map((r) => `<li>${esc(REASON_TEXT[r.metric](r))}</li>`).join('')}</ul>
      </div>
      <button type="button" data-service="${esc(a.service)}" ${viewing ? 'disabled' : ''}>${viewing ? 'Viewing' : 'Look at ' + esc(a.service)}</button>
    </article>`;
  }).join('');

  el.querySelectorAll('button[data-service]').forEach((b) => b.addEventListener('click', () => onPick(b.dataset.service)));
}
