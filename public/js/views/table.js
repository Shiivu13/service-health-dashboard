// Per-service table, worst first. Clicking (or Enter on) a row focuses that service.

import { delta, esc, fmt } from '../format.js';
import { sparkline } from '../chart.js';

const STATUS_LABEL = { critical: 'Critical', warning: 'Warning', ok: 'OK' };

export function renderTable(tbody, summary, onPick) {
  const { services, filters } = summary;
  if (!services.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="muted">No service matches “${esc(filters.q)}”.</td></tr>`;
    return;
  }

  const wk = (change) => `<span class="small">${delta(change, { suffix: ' wk' })}</span>`;
  tbody.innerHTML = services.map((r) => `
    <tr data-service="${esc(r.service)}" class="${r.service === filters.service ? 'selected' : ''}" tabindex="0"
        aria-label="${esc(r.service)}: ${STATUS_LABEL[r.status]}. Press Enter to focus on this service.">
      <td><strong>${esc(r.service)}</strong><span class="region">${esc(r.region)}</span></td>
      <td><span class="badge ${r.status}">${STATUS_LABEL[r.status]}</span></td>
      <td class="num">${fmt.pct(r.errorRate)}${wk(r.errorRateChange)}</td>
      <td class="num">${fmt.ms(r.p95Median)}${wk(r.p95Change)}</td>
      <td class="num">${fmt.usd0(r.cost)}${r.costMissing ? `<span class="small muted">excl. ${r.costMissing} day${r.costMissing > 1 ? 's' : ''} with bad cost</span>` : ''}${wk(r.costChange)}</td>
      <td class="num">${fmt.usd0(r.costPerMillion)}</td>
      <td>${sparkline(r.trend)}</td>
    </tr>`).join('');

  tbody.querySelectorAll('tr[data-service]').forEach((tr) => {
    // Clicking the selected row again goes back to all services.
    const pick = () => onPick(tr.dataset.service === filters.service ? 'all' : tr.dataset.service);
    tr.addEventListener('click', pick);
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
    });
  });
}
