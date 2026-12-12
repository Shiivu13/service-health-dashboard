// "Data checks" section: every change the cleaner made, in plain English.

import { esc } from '../format.js';

const ACTION_LABEL = { dropped: 'Left out', nulled: 'Blanked', adjusted: 'Fixed', reported: 'Flagged' };

export function renderQuality({ summaryEl, listEl, linkEl }, quality) {
  summaryEl.textContent = `${quality.rawRows} rows in the file, ${quality.cleanRows} used. Each change below was made automatically when the data loaded.`;
  listEl.innerHTML = quality.issues.map((i) =>
    `<li><span class="tag">${ACTION_LABEL[i.action] || esc(i.action)}</span>` +
    `${i.date ? `<strong>${esc(i.date)}</strong> ` : ''}${i.service ? `${esc(i.service)}: ` : ''}${esc(i.message)}</li>`,
  ).join('');
  // The long words are hidden on phones (see .long in styles.css).
  // One wrapping <span>: the link is a flex box, and flex drops spaces between its direct children.
  linkEl.innerHTML = `<span>${quality.issues.length} <span class="long">data </span>issues<span class="long"> handled</span> →</span>`;
  linkEl.hidden = false;
}
