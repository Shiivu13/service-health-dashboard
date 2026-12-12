// How numbers, dates and changes are written on the page. Change a format here
// and it changes everywhere.

/** Escape text before putting it into innerHTML. Use for ANY value from data or the URL. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const DASH = '—';

export const fmt = {
  pct: (v, digits = 2) => (v == null ? DASH : (v * 100).toFixed(digits) + '%'),
  ms: (v) => (v == null ? DASH : Math.round(v).toLocaleString('en-US') + ' ms'),
  usd: (v) => (v == null ? DASH : '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
  usd0: (v) => (v == null ? DASH : '$' + Math.round(v).toLocaleString('en-US')),
  count(v) {
    if (v == null) return DASH;
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(1) + 'k';
    return String(v);
  },
  /** 'Oct 21' */
  date: (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
  /** 'Wed, Oct 21' */
  day: (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }),
  /** 'last 7 days' / 'last day' */
  window: (n) => (n === 1 ? 'last day' : `last ${n} days`),
};

export const isWeekend = (date) => [0, 6].includes(new Date(date + 'T00:00:00Z').getUTCDay());

/**
 * A change vs the previous period as HTML, e.g. '▲ +72% vs prior 7 days'.
 * Coloured red/green only past `flatBelow` (25%, the same bar the alerts use),
 * so ordinary day-to-day noise stays grey.
 */
export function delta(change, { upIsBad = true, flatBelow = 0.25, suffix = '' } = {}) {
  if (change == null) return `<span class="delta flat">no earlier period to compare</span>`;
  const pct = Math.round(change * 100);
  const arrow = pct > 0 ? '▲' : pct < 0 ? '▼' : '';
  let tone = 'flat';
  if (Math.abs(change) >= flatBelow) tone = (change > 0) === upIsBad ? 'bad' : 'good';
  return `<span class="delta ${tone}">${arrow} ${pct > 0 ? '+' : ''}${pct}%${suffix}</span>`;
}
