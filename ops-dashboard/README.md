# Service health dashboard

A small operations dashboard for reviewing 30 days of usage across eight services. The page puts worsening services and the main operating metrics above the service table, daily trend, and data-quality notes.

## Run it

From this project directory:

```sh
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000). `npm install` also installs the frontend dependencies through the root `postinstall` script. For development, run `npm run dev` and open the Vite URL it prints. Run the checks with `npm test`.

## Deploy to Vercel

The Vercel config builds the Vite page into `web/dist` and deploys the four `/api/*` handlers as Node functions. If the GitHub repository contains this project inside an `ops-dashboard/` subdirectory, set the Vercel project's **Root Directory** to `ops-dashboard`; if this project is the repository root, leave that setting at `.`. Then redeploy. The Vercel deployment should serve `/api/summary` as JSON instead of returning the SPA HTML page.

## What is included

- Express API routes for summary metrics, daily time series, service names, and data-quality issues.
- A React dashboard with service selection, date range, local service search, sortable service table, and latency/error-rate chart toggle.
- Three decision metrics: error rate, request-weighted approximate p95, and cost per 1,000 requests.
- A data-derived attention banner and a collapsible audit of data changes.
- Vitest coverage for cleaning, metric calculations, trend windows, and the summary endpoint.

## Data handling

All cleaning happens in the pure `server/clean.js` module before API startup. The observed data issues and actions are:

| Date | Service | Issue | Action |
| --- | --- | --- | --- |
| 2026-10-05 | media-resize | p95 is null | Kept the row and omitted it from latency calculations; requests, errors, and cost remain included. |
| 2026-10-09 | search | Cost is -$130.28 | Set cost to null and excluded both its cost and its requests from cost-per-1k calculations. No replacement was guessed. |
| 2026-10-12 | payments-api | Exact duplicate | Dropped the second row for the same date and service. |
| 2026-10-15 | auth-api | p95 is null | Kept the row and omitted it from latency calculations; requests, errors, and cost remain included. |
| 2026-10-19 | Payments-API | Wrong casing and service assignment | Normalized the name, then reassigned this row to web-gateway. Its roughly 588k requests and 46 ms p95 match web-gateway, while payments-api already has a roughly 95k request row and web-gateway has no row that day. |

Each action is returned from `/api/quality` and shown in the page. General malformed rows are dropped with a reason when dates, numeric fields, nonnegative counts, or `errors <= requests` are invalid. Unknown date formats are rejected.

## Metric and status decisions

- Error rate is total errors divided by total requests, never an average of daily rates.
- Approximate p95 is a request-weighted average of daily p95 values. Null p95 days are excluded, and the worst observed day is shown alongside it.
- Cost per 1k is total known cost divided by requests from rows with known costs, multiplied by 1,000. A null cost excludes that row from both parts of this ratio.
- Trend compares the last seven observed calendar dates in the selected range with the preceding seven observed dates. Every service uses the same date windows; a missing service observation contributes no counts on that date. Short ranges compare the available windows.
- A service is `Act` at error rate >= 2%, or when error rate rose by >= 1 percentage point. It is `Watch` at error rate >= 1%, error rate rose by >= 0.3 percentage points, or approximate p95 rose by >= 30%. Otherwise it is `OK`.
- The attention banner calls out a service when approximate p95 rose by at least 30% and error rate rose by at least 0.3 percentage points between the comparison windows. These thresholds are named in `server/metrics.js` and `server/insights.js`.

## Assumptions and where I stopped

- The checked-in file covers October 1–30, 2026. Filters default to the full available range.
- The October 19 reassignment follows the explicit evidence in the brief; no other service names or rows are inferred.
- The chart is a small accessible SVG drawn by the page, avoiding another runtime dependency for this compact dashboard.
- The project directory is `ops-dashboard/` inside the provided workspace; run the commands from there.
- I stopped at this single-process, file-backed version. It does not persist corrections or provide user-configurable thresholds.

With more time, I would add a small browser-level test that checks keyboard use and the dashboard's loading, empty, and error states in a real browser.
