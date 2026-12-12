// Date helpers. Every date in this project is a 'YYYY-MM-DD' string in UTC.
// Strings in that format sort correctly as plain text, so comparisons like
// `a.date < b.date` are safe everywhere.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date such as '2026-10-01' (rejects '2026-02-30'). */
export function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** '2026-10-01' + 3 -> '2026-10-04'. n may be negative. */
export function addDays(date, n) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Every date from `from` to `to`, both included. Empty if from > to. */
export function dateSpan(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
