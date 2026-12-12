// HTTP layer: routes, error handling, static files. All the number work is
// in src/dataset.js and src/metrics/, so this file only translates HTTP.

import http from 'node:http';
import { metaResponse, parseFilters, summaryResponse, usageResponse } from '../dataset.js';
import { serveStatic } from './static.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function sendJson(res, status, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

// Routes that need filters share the same validation.
const FILTERED_ROUTES = {
  '/api/summary': summaryResponse,
  '/api/usage': usageResponse,
};

/**
 * @param {ReturnType<import('../dataset.js').buildDataset>} data
 * @param {{ publicDir: string }} options
 */
export function createServer(data, { publicDir }) {
  return http.createServer((req, res) => {
    try {
      handle(req, res, data, publicDir);
    } catch (err) {
      // One bad request must never take the whole server down.
      console.error(`${req.method} ${req.url} failed:`, err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong on the server. The details are in the server log.' });
      else res.end();
    }
  });
}

function handle(req, res, data, publicDir) {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Only GET is supported.' });

  if (url.pathname === '/api/meta') return sendJson(res, 200, metaResponse(data));

  const route = FILTERED_ROUTES[url.pathname];
  if (route) {
    if (!data.rows.length) return sendJson(res, 503, { error: 'The data file has no usable rows.' });
    const parsed = parseFilters(url.searchParams, data);
    if (parsed.error) return sendJson(res, 400, { error: parsed.error });
    return sendJson(res, 200, route(data, parsed.filters));
  }

  if (url.pathname.startsWith('/api/')) return sendJson(res, 404, { error: `No endpoint ${url.pathname}.` });
  return serveStatic(publicDir, url.pathname, res, SECURITY_HEADERS);
}
