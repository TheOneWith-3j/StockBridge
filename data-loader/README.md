# Data loader

Pulls daily stock prices from Alpha Vantage and saves them to PostgreSQL. This is the only thing that writes to the database. The services just read from it and never call Alpha Vantage.

It runs once and exits, so on IBM Cloud it should be a Code Engine job and not an app.

## Setup

```bash
npm install
```

Settings come from the `.env` file in the repo root (copy `.env.example`). You need `DB_USER_RW` and `DB_PASSWORD_RW`, and `ALPHA_VANTAGE_API_KEY` if you want to run a load.

## Commands

| Command | What it does |
|---|---|
| `npm run load` | Get prices from Alpha Vantage and save them (20 API calls, about 5 min) |
| `npm run seed` | Load `database/seed/daily_stock_prices.csv` into the database, no API key needed |
| `npm run export` | Write the prices in the database back to that CSV |
| `npm test` | Unit tests |
| `npm run test:db` | Tests against the local Docker database |

If you just need data locally, run `npm run seed`.
To seed or load only selected symbols, pass a comma-separated list after `--`,
for example `npm run seed -- AAPL,MSFT` or `npm run load -- AAPL,MSFT`.
Without a list, the loader uses every ticker in `config/tickers.json`.
The architecture UI offers the same full-list, first-N, and individual ticker
selection for both CSV seeding and live refresh.
Live loads skip tickers successfully fetched in the previous 12 hours by
default. Pass `--force` to make a deliberate refresh ignore that skip, for
example `npm run load -- AAPL --force`; this still consumes Alpha Vantage
requests and remains subject to the daily quota.

## How a load works

1. Adds the tickers from `config/tickers.json` to `companies`.
2. Gets the last 100 trading days for each ticker, 15 seconds apart.
3. Checks each row (valid date, prices above 0, high >= low, no duplicates) and skips bad ones.
4. Inserts new rows and updates changed ones, so it's safe to run again.
5. Updates `trading_days`, saves the run to `load_runs` and rewrites the seed CSV.

If Alpha Vantage rate limits us the run stops. Running it again within 12 hours only fetches the tickers that were missed.

## Settings

| Variable | Default |
|---|---|
| `ALPHA_VANTAGE_API_KEY` | required for `load` |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | `localhost`, `5432`, `stockbridge_db` |
| `DB_USER_RW`, `DB_PASSWORD_RW` | required |
| `DB_SSL` | `false` |
| `AV_REQUEST_DELAY_MS` | `15000` |
| `AV_MAX_RETRIES` | `3` |
| `AV_DAILY_REQUEST_LIMIT` | `25` |
| `SKIP_IF_LOADED_WITHIN_HOURS` | `12` |
| `LOG_LEVEL` | `info` |

## Notes

- The free key only returns the last 100 trading days and allows 25 requests a day.
- Prices are not split adjusted. The loader logs a warning if a close moves more than 40% in a day.
- Run it after the market closes (5pm ET). If it runs earlier, today's row is skipped until the next run.
