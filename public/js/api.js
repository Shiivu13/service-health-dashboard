// Where the page gets its data.
//
// <meta name="data-source"> in index.html decides:
//   "api"     the Node server (GET api/meta, api/summary)  <- npm start
//   "static"  no server; local-api.js runs the same src/ code in the browser
//             <- dist/ build for GitHub Pages (scripts/build-static.js sets it)
// Nothing else on the page knows or cares which one it got.
//
// Paths are relative (no leading '/') so the site also works under a
// sub-path like https://user.github.io/repo/.

let backendPromise = null;

function backend() {
  backendPromise ??= detectBackend();
  return backendPromise;
}

async function detectBackend() {
  const source = document.querySelector('meta[name="data-source"]')?.content;
  if (source === 'static') {
    const { createLocalBackend } = await import('./local-api.js');
    return createLocalBackend();
  }
  const meta = await getJson('api/meta');
  return { mode: 'server', meta: async () => meta, summary: (params) => getJson('api/summary?' + params) };
}

async function getJson(url) {
  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || res.statusText);
  return body;
}

/** @returns {Promise<{mode: 'server'|'static', meta: object}>} */
export async function getMeta() {
  const b = await backend();
  return { mode: b.mode, meta: await b.meta() };
}

/** @param {URLSearchParams} params  service, from, to, q */
export async function getSummary(params) {
  return (await backend()).summary(params);
}
