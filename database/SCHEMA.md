# StockBridge database schema (contract version 2)

The schema in `database/init.sql` is the only thing the data loader shares with
services S1–S7 (ASR4). Treat it as a contract: columns may be added, but nothing
here is renamed or removed without the whole team agreeing.

| Version | Change |
|---|---|
| 1 | `companies`, `daily_stock_prices`, roles `stock_writer` and `stock_reader` |
| 2 | Added `trading_days`, `load_runs`, `load_run_items`, `daily_stock_prices.updated_at`; reader is forced read-only with a 3 s query timeout; writer lost DELETE |

After pulling a new version, recreate the local database once, because the init
file only runs on an empty volume:

```bash
npm run docker:down
```

```bash
npm run docker:up
```

## Who can do what (ASR5)

| Role | Used by | Rights |
|---|---|---|
| `stock_writer` | data loader only | SELECT, INSERT, UPDATE. No DELETE, TRUNCATE or DDL |
| `stock_reader` | S1–S7 via `packages/db-client` | SELECT only; every transaction is read-only; queries are cancelled after 3 s |

## Tables

### `companies`
One row per supported ticker. A ticker is valid if and only if it is in this table.

`ticker` (PK, uppercase), `name`, `sector`, `currency`, `created_at`, `updated_at`

### `daily_stock_prices`
One row per ticker per trading day. Primary key `(ticker, trade_date)`.

`ticker`, `trade_date`, `open_price`, `high_price`, `low_price`, `close_price`
(all `NUMERIC(12,4)`), `volume` (`BIGINT`), `created_at`, `updated_at`

Rules services can rely on:

- A missing day is an **absent row**. Prices are never 0 or NULL.
- `high_price` is at least `low_price`, and both bracket open and close.
- Prices are raw as-traded values from Alpha Vantage. They are **not adjusted
  for stock splits or dividends**.
- History starts about 100 trading days before the first load and grows by one
  day per trading day.

### `trading_days`
One row per date on which at least one ticker has a price.
`trade_date` (PK), `ticker_count`.

### `load_runs` and `load_run_items`
The loader's log: one `load_runs` row per run, one `load_run_items` row per
ticker in that run. Services can read `max(finished_at)` to show "data as of".

## Query recipes

Nearest earlier trading day for a weekend or holiday (S2, S5, S6):

```sql
SELECT max(trade_date) FROM trading_days WHERE trade_date <= $1;
```

Percent change for all tickers between two dates in one query (S6). Tickers
missing either date drop out of the result instead of showing a false value:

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

Closes for several tickers aligned by date, with gaps visible as NULL (S3):

```sql
SELECT td.trade_date, c.ticker, p.close_price
  FROM trading_days td
  CROSS JOIN (SELECT unnest($1::text[]) AS ticker) c
  LEFT JOIN daily_stock_prices p ON p.trade_date = td.trade_date AND p.ticker = c.ticker
 WHERE td.trade_date BETWEEN $2 AND $3
 ORDER BY td.trade_date, c.ticker;
```

20-day and 50-day moving averages (S7). `n50` below 50 means there is not
enough history before that day:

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
