// The big headline: says in one line whether anything needs attention today.

import { esc, fmt } from '../format.js';

export function renderHero({ headlineEl, subtitleEl }, summary, serviceCount) {
  const { alerts, filters } = summary;
  const single = filters.service !== 'all';

  if (alerts.length === 1) {
    headlineEl.innerHTML = `<em>${esc(alerts[0].service)}</em> needs you this morning.`;
  } else if (alerts.length > 1) {
    headlineEl.innerHTML = `<em>${alerts.length} services</em> need you this morning.`;
  } else {
    headlineEl.innerHTML = `All ${serviceCount} services look <em>steady</em>.`;
  }

  const range = `${fmt.date(filters.from)} – ${fmt.date(filters.to)}, ${filters.to.slice(0, 4)}`;
  subtitleEl.textContent = `${range} · ${single ? 'showing ' + filters.service : serviceCount + ' services'}`;
}
