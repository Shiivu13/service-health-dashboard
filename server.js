// Entry point: `npm start`.
// Reads the data file once, cleans it, and serves the API and the page.
//
//   PORT=4000 npm start                    other port
//   DATA_FILE=path/to/file.json npm start  other data file

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDataset } from './src/dataset.js';
import { createServer } from './src/server/app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = process.env.DATA_FILE || path.join(here, 'data', 'service-usage.json');
const PORT = Number(process.env.PORT) || 3000;

function readData(file) {
  try {
    return buildDataset(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (err) {
    console.error(`Could not load ${file}: ${err.message}`);
    process.exit(1);
  }
}

const data = readData(DATA_FILE);
if (!data.rows.length) console.warn('Warning: the data file has no usable rows. The page will show an error.');

createServer(data, { publicDir: path.join(here, 'public') })
  .on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Try: PORT=3001 npm start` : err.message);
    process.exit(1);
  })
  .listen(PORT, () => {
    console.log(`Loaded ${data.rawCount} rows -> ${data.rows.length} clean rows, ${data.issues.length} data issues noted.`);
    console.log(`Dashboard: http://localhost:${PORT}`);
  });
