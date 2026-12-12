# Service health: the page to open first

A small Node server and one page for an operations lead who has ten minutes in the morning
and 30 days of usage data for eight services.

```
npm start              # http://localhost:3000
npm test               # 30 tests, node:test
npm run build:static   # dist/: the same page with no server, for GitHub Pages
```

Needs Node 22 or newer. There are no dependencies, so `npm install` is not needed.

**Live demo:** https://shiivu13.github.io/service-health-dashboard/ is the static build. GitHub Pages
can't run a server, so there the page runs the same cleaning and metrics code (`src/`) in the
browser. The numbers are identical. Locally, `npm start` serves the real API. Every push to `main`
runs the tests first and deploys only if they pass ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)).
Deployment is turned on by the repository variable `DEPLOY_PAGES=true`.

## What the page answers, top to bottom

1. **Is anything getting worse?** A "needs attention" box at the top lists any service whose last
   week is clearly worse than the week before. For each one it gives the numbers and the day it
   started. With this data it flags `search`: the error rate went from 0.84% to 2.70% (3.2×) and
   the typical p95 from 264 ms to 1,102 ms (4.2×), worse every day since Wed Oct 21. Nothing else
   is flagged.
2. **Three numbers, last 7 days compared with the 7 before:** error rate, spend, and requests
   (or p95 latency when one service is selected).
3. **Two charts:** daily error rate, and daily spend (or p95 for a single service). Weekends are
   shaded, and the "worse from here" line marks where a flagged service turned.
4. **A per-service table** sorted worst first, with week-over-week change and a sparkline.
   Click a row to focus on that service.
5. **Data checks:** every change made to the raw file, and why.

Filters: service, date range, and a search box over service name and region. The filters live
in the URL, so a view can be bookmarked or shared (`/?service=search&from=2026-10-15`).

## Rough edges in the data and what I did

The file has 241 rows. 239 are used.

| What | Where | What I did |
|---|---|---|
| `p95_ms: null` | media-resize Oct 5, auth-api Oct 15 | Kept the row and left latency blank. It is not 0 ms. Latency medians skip it and the chart shows a gap. |
| Negative cost `-130.28` | search Oct 9 | Left out of spend totals instead of subtracting it. It could be a sign error or a credit booked as usage. Either way it isn't that day's usage cost. |
| Exact duplicate row | payments-api Oct 12 | Counted once. |
| `Payments-API` (wrong case) | Oct 19 | Lower-cased the name. That produced a second payments-api row for Oct 19 with different numbers: 588k requests, against roughly 95k on a normal day. |
| ...and its numbers belong to web-gateway | Oct 19 | web-gateway has no row on Oct 19, and the stray row matches web-gateway's normal size. I **did not** move it to web-gateway, because that would be a guess. I left the row out and the Data checks panel says where it probably belongs. |
| Missing day | web-gateway Oct 19 | Reported. The chart shows a gap. Week-over-week spend and request changes use each service's daily average, so the missing day doesn't look like a 20% spend jump the following week. Without this fix web-gateway showed +23% spend week over week. With it the change is +5%. |
| Row out of order | ledger Oct 25, filed after Oct 26 | Rows are sorted by date. |

The cleaner applies general rules, not fixes for these exact rows. It also drops rows with
impossible dates, negative or non-integer counts, or more errors than requests. All of it is in
[`src/clean.js`](src/clean.js), and each rule has a test in [`test/clean.test.js`](test/clean.test.js).

## Decisions worth knowing

- **Weekends.** Traffic drops about 40% on Saturdays and Sundays. A "last 3 days vs the 3
  before" comparison would flag every Monday. All comparisons are a full week against the full
  week before, so both sides have the same weekday mix.
- **The alert rule** ([`src/metrics.js`](src/metrics.js), `THRESHOLDS`):
  - Error rate: at least 1.5× the previous week *and* at least 0.2 points higher. The second
    condition stops a quiet service going from 0.01% to 0.02% from raising an alert. 3× or more
    is critical.
  - Typical p95: at least 1.25× and at least 20 ms higher. 2× or more is critical.
  - Cost per request: at least 1.25×, which means spend is growing faster than traffic.
  - "Since" is the first day from which the metric stayed above that ratio of its first-14-day
    median.
- **Latency is never averaged across services.** A blended p95 of `reports` (~950 ms) and
  `web-gateway` (~45 ms) describes neither of them, so the all-services view shows requests and
  spend instead.
- **Error rate is total errors ÷ total requests**, not an average of daily rates.
- **"Typical p95" is the median of daily p95s.** True percentiles can't be rebuilt from daily
  p95 values, so this is a summary. The label says so.

## API

| Endpoint | Returns |
|---|---|
| `GET /api/meta` | Services, date range, and the full data-quality report |
| `GET /api/summary?service=&from=&to=&q=` | Everything the page draws: KPIs, alerts, the per-service table, and the daily series |
| `GET /api/usage?service=&from=&to=` | The cleaned rows |

An unknown service, a malformed date, or a date range with no data in it returns 400 with a
message saying what is wrong. Dates partly outside the data are clamped to it, and dates given
backwards are swapped. The page shows the range that was actually used. An unexpected error
returns 500, and the server keeps serving other requests.

## Code map: where to look when something is wrong

Each file does one job and starts with a comment saying what that job is.

```
server.js                  entry point: read data file, start server
src/
  clean.js                 raw JSON -> trusted rows + issue log (5 steps, one function each)
  dataset.js               clean once; build the API responses; validate query params
  metrics/
    aggregate.js           totals: error rate, spend, median p95, missing-day normalisation
    alerts.js              "is it getting worse?" rules, all tunable in THRESHOLDS
    summary.js             everything the page draws for one set of filters
  lib/dates.js, stats.js   small helpers (date maths, median, % change)
  server/
    app.js                 routes, status codes, error handling
    static.js              serves public/, blocks paths outside it
public/
  index.html, styles.css
  js/main.js               filter state, URL sync, calls each view
  js/api.js                server API or in-browser mode (static build)
  js/format.js             how numbers, dates and changes are written
  js/chart.js              SVG line chart and sparkline
  js/views/*.js            one file per page section
scripts/build-static.js    builds dist/ for GitHub Pages
test/                      clean, metrics, and server tests
```

| If this looks wrong... | ...look here |
|---|---|
| A row was dropped, kept, or fixed wrongly | `src/clean.js`, the step named in the Data checks message |
| An alert fires too often or not at all | `THRESHOLDS` in `src/metrics/alerts.js` |
| A total, error rate, or % change is off | `src/metrics/aggregate.js`, then `buildKpis` / `buildServiceTable` in `src/metrics/summary.js` |
| The API returns the wrong status code | `src/server/app.js`, `parseFilters` in `src/dataset.js` |
| A number is formatted badly | `public/js/format.js` |
| A section of the page draws wrongly | `public/js/views/<section>.js` |
| A chart axis, gap or tooltip is off | `public/js/chart.js` |

Every rule has a test with the same name in `test/`. Fix the rule, then run `npm test`.

## How I checked it

- `npm test` runs 30 tests. They cover:
  - every cleaning rule, with small fixtures
  - each alert rule: steady data, a real spike, a tiny spike that must be ignored, a
    latency-only rise, and a cost-only rise
  - the missing-day normalisation and the date clamping
  - the API: bad input, date ranges outside the data, an empty data file, an unexpected error
    (the server must survive it), and path-traversal attempts
  - the result on the real file: 239 rows, and exactly one alert, for `search`, starting Oct 21
- I opened the page and went through each view: all services, `search` alone, a range that ends
  Oct 20 (before the slowdown, so nothing should be flagged, and nothing is), the search box,
  web-gateway across the Oct 19 gap, and light and dark mode.
- One test failed while I was writing it. Its fixture started the error spike inside the
  comparison week, so the code was right and the test was wrong. I fixed the fixture.
- A second QA pass, done as a tester trying to break the page, found eight bugs. All are fixed
  and each has a test:
  - Dates before the data produced a range in 2025.
  - A one-day range was still labelled "last 7 days".
  - Any unexpected error would have stopped the server.
  - An empty data file crashed the server.
  - Charts overflowed the screen on a phone.
  - The alert button squeezed the text on a phone.
  - Table headers broke onto several lines on a phone.
  - Dates picked backwards were shown backwards in the form.

## One thing I'd change

The alert thresholds are fixed numbers I picked by looking at this month of data. With more
history I would set them per service from that service's own normal day-to-day variation, for
example by flagging values more than 3 standard deviations from a 4-week baseline. That would
catch a quiet service drifting, and it wouldn't page on a noisy one. I would also want the
source system to send an explicit "no data" record instead of silently skipping a day, because
a missing day and a zero day look identical until someone checks.

## Where I stopped

- The page loads the whole dataset into memory, which is fine for 240 rows. A real feed would
  need a database and incremental loading.
- Region is shown but can't be filtered on separately. Search covers it.
- The page has no automated browser test. I checked it by hand, as described above. Playwright
  would be the next thing to add.
