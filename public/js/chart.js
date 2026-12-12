// Hand-drawn SVG charts: no library. A line chart with hover tooltip, and a
// tiny sparkline for the table.

import { esc, fmt, isWeekend } from './format.js';

const SIZE = { width: 560, height: 220, top: 14, right: 12, bottom: 24, left: 52 };
const Y_TICKS = 4;
const MAX_X_LABELS = 6;

/**
 * Draw a single-series line chart into a <figure>.
 * - weekends are shaded
 * - a null value breaks the line (missing day), it is never drawn as 0
 * - `marker` (a date) draws a "worse from here" line
 *
 * @param {HTMLElement} figure
 * @param {object} o
 * @param {string} o.title
 * @param {string} o.note                 grey text after the title
 * @param {{date: string, value: number|null}[]} o.points
 * @param {(v: number) => string} o.axisFormat
 * @param {(p: object) => string} o.tip   tooltip text for a point with a value
 * @param {string|null} [o.marker]
 * @param {HTMLElement} tooltip           shared tooltip element
 */
export function lineChart(figure, { title, note, points, axisFormat, tip, marker }, tooltip) {
  const { width: W, height: H, top, right, bottom, left } = SIZE;
  const innerW = W - left - right;
  const innerH = H - top - bottom;
  const caption = `<figcaption>${esc(title)} <span>· ${esc(note)} · shaded = weekend</span></figcaption>`;

  const values = points.map((p) => p.value).filter((v) => v != null);
  if (!values.length) {
    figure.innerHTML = caption + `<svg viewBox="0 0 ${W} ${H}"><text class="empty" x="${W / 2}" y="${H / 2}" text-anchor="middle">No data in this range</text></svg>`;
    return;
  }

  const max = niceMax(Math.max(...values));
  const n = points.length;
  const step = n > 1 ? innerW / (n - 1) : 0;
  const x = (i) => left + (n > 1 ? i * step : innerW / 2);
  const y = (v) => top + innerH - (v / max) * innerH;

  const parts = [
    weekendBands(points, x, step, { left, top, innerW, innerH }),
    yAxis(max, y, axisFormat, { left, W, right }),
    xAxis(points, x, H),
    marker ? markerLine(points, marker, x, top, innerH) : '',
    `<path class="line" d="${linePath(points, x, y)}"/>`,
    loneDots(points, x, y),
    `<line class="crosshair" x1="0" x2="0" y1="${top}" y2="${top + innerH}" visibility="hidden"/>`,
    `<circle class="dot hover" r="5" visibility="hidden"/>`,
    `<rect class="hit" x="${left}" y="0" width="${innerW}" height="${H}" fill="transparent"/>`,
  ];
  figure.innerHTML = caption + `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${parts.join('')}</svg>`;

  attachHover(figure.querySelector('svg'), { points, x, y, step, left, tip, tooltip });
}

function weekendBands(points, x, step, { left, top, innerW, innerH }) {
  const band = Math.max(step, 6);
  return points.map((p, i) => {
    if (!isWeekend(p.date)) return '';
    const x0 = Math.max(left, x(i) - band / 2);
    const x1 = Math.min(left + innerW, x(i) + band / 2);
    return `<rect class="weekend" x="${x0}" y="${top}" width="${x1 - x0}" height="${innerH}"/>`;
  }).join('');
}

function yAxis(max, y, axisFormat, { left, W, right }) {
  let out = '<g class="grid axis">';
  for (let t = 0; t <= Y_TICKS; t++) {
    const v = (max / Y_TICKS) * t;
    out += `<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}"/>`;
    out += `<text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${esc(axisFormat(v))}</text>`;
  }
  return out + '</g>';
}

function xAxis(points, x, H) {
  const n = points.length;
  const every = Math.max(1, Math.ceil(n / MAX_X_LABELS));
  let out = '<g class="axis">';
  points.forEach((p, i) => {
    // Label the last day too, unless it would sit on top of the previous label.
    const lastFits = i === n - 1 && (n - 1) % every >= every / 2;
    if (i % every === 0 || lastFits) out += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(fmt.date(p.date))}</text>`;
  });
  return out + '</g>';
}

function markerLine(points, date, x, top, innerH) {
  const i = points.findIndex((p) => p.date === date);
  if (i < 0) return '';
  return `<g class="marker"><line x1="${x(i)}" x2="${x(i)}" y1="${top}" y2="${top + innerH}"/>` +
    `<text x="${x(i) - 4}" y="${top + 10}" text-anchor="end">worse from here</text></g>`;
}

/** SVG path that lifts the pen at null values, so missing days show as gaps. */
function linePath(points, x, y) {
  let d = '';
  let penDown = false;
  points.forEach((p, i) => {
    if (p.value == null) { penDown = false; return; }
    d += `${penDown ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`;
    penDown = true;
  });
  return d;
}

/** A point with gaps on both sides is invisible as a path, so give it a dot. */
function loneDots(points, x, y) {
  return points.map((p, i) => {
    const lone = p.value != null && points[i - 1]?.value == null && points[i + 1]?.value == null;
    return lone ? `<circle class="dot" cx="${x(i)}" cy="${y(p.value)}" r="4"/>` : '';
  }).join('');
}

function attachHover(svg, { points, x, y, step, left, tip, tooltip }) {
  const hit = svg.querySelector('.hit');
  const cross = svg.querySelector('.crosshair');
  const dot = svg.querySelector('.dot.hover');
  const n = points.length;

  hit.addEventListener('mousemove', (e) => {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const local = pt.matrixTransform(svg.getScreenCTM().inverse());
    const i = Math.max(0, Math.min(n - 1, Math.round((local.x - left) / (step || 1))));
    const p = points[i];

    cross.setAttribute('x1', x(i));
    cross.setAttribute('x2', x(i));
    cross.setAttribute('visibility', 'visible');
    if (p.value != null) {
      dot.setAttribute('cx', x(i));
      dot.setAttribute('cy', y(p.value));
      dot.setAttribute('visibility', 'visible');
    } else {
      dot.setAttribute('visibility', 'hidden');
    }

    tooltip.textContent = p.value == null ? `${fmt.day(p.date)} · no data reported` : tip(p);
    tooltip.hidden = false;
    const maxLeft = document.documentElement.clientWidth - tooltip.offsetWidth - 8;
    tooltip.style.left = Math.min(e.clientX + 12, maxLeft) + 'px';
    tooltip.style.top = e.clientY - 36 + 'px';
  });

  hit.addEventListener('mouseleave', () => {
    tooltip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
  });
}

/** Round the axis top up to a value that divides into 4 clean ticks. */
function niceMax(v) {
  if (v <= 0) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(v)));
  for (const s of [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10]) if (s * power >= v) return s * power;
  return 10 * power;
}

/** Small trend line for a table cell. Gaps stay gaps. */
export function sparkline(values) {
  const W = 120;
  const H = 28;
  const present = values.filter((v) => v != null);
  if (!present.length) return '';
  const max = Math.max(...present) || 1;
  const step = values.length > 1 ? W / (values.length - 1) : 0;
  const points = values.map((value) => ({ value }));
  const d = linePath(points, (i) => i * step, (v) => H - 2 - (v / max) * (H - 4));
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}"/></svg>`;
}
