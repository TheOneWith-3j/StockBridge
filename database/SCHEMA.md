# Database schema

Defined in `database/init.sql`. Services S1-S7 read from it, only the data loader writes to it.

If you pull a change to `init.sql`, recreate your local database (the init file only runs on an empty volume):

```bash
npm run docker:down
npm run docker:up
```

Then run `npm run seed` in `data-loader/` to load the prices.

## Roles

| Role | Used by | Can do |
|---|---|---|
| `stock_writer` | data loader | SELECT, INSERT, UPDATE |
| `stock_reader` | S1-S7 (`packages/db-client`) | SELECT only, 3s query timeout |

## Tables

**companies** - one row per supported ticker.
`ticker` (PK), `name`, `sector`, `currency`, `created_at`, `updated_at`

**daily_stock_prices** - one row per ticker per trading day, PK `(ticker, trade_date)`.
`open_price`, `high_price`, `low_price`, `close_price` are `NUMERIC(12,4)`, `volume` is `BIGINT`.

- If a day is missing there is no row for it. Prices are never 0 or NULL.
- Prices are not adjusted for splits or dividends.
- We only have about 100 trading days of history (free API limit). It grows by one day each time the loader runs.

**trading_days** - one row per date that has prices. `trade_date` (PK), `ticker_count`.

**load_runs**, **load_run_items** - log of loader runs, one row per run and one row per ticker in a run.

## Example queries

Nearest earlier trading day (for weekends and holidays):

```sql
SELECT max(trade_date) FROM trading_days WHERE trade_date <= $1;
```

Percent change for all tickers between two dates (S6):

```sql
WITH d AS (
  SELECT (SELECT max(trade_date) FROM trading_days WHERE trade_date <= $1) AS start_date,
         (SELECT max(trade_date) FROM trading_days WHERE trade_date <= $2) AS end_date
)
SELECT s.ticker, d.start_date, d.end_date,
       s.close_price AS start_price, e.close_price AS end_price,
       round((e.close_price - s.close_price) / s.close_price * 100, 2) AS pct_change
  FROM d
  JOIN daily_stock_prices s ON s.trade_date = d.start_date
  JOIN daily_stock_prices e ON e.trade_date = d.end_date AND e.ticker = s.ticker
 ORDER BY pct_change DESC;
```

Closes for several tickers lined up by date, missing days come back as NULL (S3):

```sql
SELECT td.trade_date, c.ticker, p.close_price
  FROM trading_days td
  CROSS JOIN (SELECT unnest($1::text[]) AS ticker) c
  LEFT JOIN daily_stock_prices p ON p.trade_date = td.trade_date AND p.ticker = c.ticker
 WHERE td.trade_date BETWEEN $2 AND $3
 ORDER BY td.trade_date, c.ticker;
```

20 and 50 day moving averages (S7). If `n50` is under 50 there isn't enough history for that day:

```sql
SELECT * FROM (
  SELECT trade_date, close_price,
         avg(close_price) OVER w20 AS ma20,
         avg(close_price) OVER w50 AS ma50,
         count(*) OVER w50 AS n50
    FROM daily_stock_prices
   WHERE ticker = $1 AND trade_date <= $3
  WINDOW w20 AS (ORDER BY trade_date ROWS 19 PRECEDING),
         w50 AS (ORDER BY trade_date ROWS 49 PRECEDING)
) t
WHERE trade_date >= $2
ORDER BY trade_date;
```
