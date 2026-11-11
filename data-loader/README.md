# StockBridge data loader

Downloads daily prices from Alpha Vantage ahead of time and stores them in
PostgreSQL. It is the only component with write access to the database (ASR5),
and no service ever calls Alpha Vantage itself (ASR7).

It runs once and exits, so on IBM Cloud it is a Code Engine **job**, not an app.

## What one run does

1. Takes a database lock so two runs cannot overlap, and opens a `load_runs` row.
2. Makes sure every ticker in `config/tickers.json` exists in `companies`.
3. For each ticker, one request to `TIME_SERIES_DAILY` (`outputsize=compact`,
   the latest 100 trading days), 15 seconds apart.
4. Checks every row: real weekday date, not in the future, prices above zero,
   high at least low, open and close inside the high/low range, whole-number
   volume, no duplicate dates. Bad rows are counted and logged, never stored.
5. Writes the good rows. New dates are inserted, changed values updated,
   identical rows left alone, so rerunning is safe.
6. Rebuilds `trading_days`, closes the `load_runs` row, and writes a CSV backup
   to `database/seed/daily_stock_prices.csv`.

If Alpha Vantage answers with its rate-limit message the run stops immediately
and is marked `partial`. A rerun within 12 hours skips tickers that already
loaded, so it only spends requests on the ones that are missing.

## Commands

Run these from `data-loader/` after `npm install`. Configuration comes from the
repo-root `.env` (copy `.env.example`) or from real environment variables.

| Command | What it does |
|---|---|
| `npm run load` | Fetch from Alpha Vantage and store. Uses up to 20 of the 25 daily requests |
| `npm run seed` | Load `database/seed/daily_stock_prices.csv` into the database. No API calls |
| `npm run export` | Write all stored prices to that CSV |
| `npm test` | Unit tests. No database or network needed |
| `npm run test:db` | Database tests against the local Docker PostgreSQL |

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `ALPHA_VANTAGE_API_KEY` | none, required for `load` | Free key from alphavantage.co |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | `localhost`, `5432`, `stockbridge_db` | Database location |
| `DB_USER_RW`, `DB_PASSWORD_RW` | none, required | The `stock_writer` login |
| `DB_SSL`, `DB_CA_CERT` | off | Set `DB_SSL=true` for IBM Cloud Databases |
| `AV_REQUEST_DELAY_MS` | `15000` | Pause between requests |
| `AV_MAX_RETRIES` | `3` | Attempts per ticker on network errors |
| `AV_DAILY_REQUEST_LIMIT` | `25` | Hard cap on requests per run |
| `SKIP_IF_LOADED_WITHIN_HOURS` | `12` | Skip tickers a recent run already loaded |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |

## Limits to know about

- A free key returns only the latest 100 trading days per ticker. Older days
  cannot be downloaded again, which is why the CSV backup matters.
- Prices are raw and not adjusted for stock splits. The loader logs a warning
  and notes it in `load_run_items` when a close moves more than 40% in a day.
- Run it after the US market closes. If it runs during the session, today's
  unfinished bar is held back and picked up by the next run.
