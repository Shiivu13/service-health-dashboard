// Builds dist/: a copy of the site that runs with no server, for GitHub Pages.
//
// The page normally calls the Node API. In dist/ there is no API, so this
// script flips <meta name="data-source"> to "static" and the page
// (public/js/api.js) uses public/js/local-api.js instead, which imports the
// same src/ modules the server uses and runs them in the browser. One copy of
// the logic, two ways to host it.
//
//   npm run build:static   ->  dist/index.html, dist/js/, dist/src/, dist/data/

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), dist, { recursive: true });
fs.cpSync(path.join(root, 'src'), path.join(dist, 'src'), {
  recursive: true,
  filter: (src) => !src.includes(`${path.sep}server`), // HTTP code is not needed in the browser
});
fs.mkdirSync(path.join(dist, 'data'));
fs.copyFileSync(path.join(root, 'data', 'service-usage.json'), path.join(dist, 'data', 'service-usage.json'));
fs.writeFileSync(path.join(dist, '.nojekyll'), ''); // serve files as-is on GitHub Pages

// Tell the page there is no API server (see public/js/api.js).
const indexFile = path.join(dist, 'index.html');
const html = fs.readFileSync(indexFile, 'utf8');
const marker = '<meta name="data-source" content="api">';
if (!html.includes(marker)) throw new Error(`index.html is missing ${marker}`);
fs.writeFileSync(indexFile, html.replace(marker, '<meta name="data-source" content="static">'));

console.log(`Static site written to ${path.relative(root, dist)}/`);
