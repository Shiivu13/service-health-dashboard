// Static-hosting mode (GitHub Pages). Only loaded when there is no API server.
//
// It imports ../src/dataset.js, which exists only in the dist/ build
// (npm run build:static copies src/ next to js/). The Node server never
// sends the browser here, so locally this file is unused.

import { buildDataset, metaResponse, parseFilters, summaryResponse } from '../src/dataset.js';

export async function createLocalBackend() {
  const res = await fetch('data/service-usage.json');
  if (!res.ok) throw new Error(`Could not load data/service-usage.json (${res.status})`);
  const data = buildDataset(await res.json());

  return {
    mode: 'static',
    meta: async () => metaResponse(data),
    // Same validation and same numbers as GET /api/summary on the server.
    summary: async (params) => {
      if (!data.rows.length) throw new Error('The data file has no usable rows.');
      const parsed = parseFilters(params, data);
      if (parsed.error) throw new Error(parsed.error);
      return summaryResponse(data, parsed.filters);
    },
  };
}
