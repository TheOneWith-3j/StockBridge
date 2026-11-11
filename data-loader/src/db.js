import pg from 'pg';

const ADVISORY_LOCK_KEY = 447101;

export async function connect(dbConfig) {
  const client = new pg.Client({ ...dbConfig, connectionTimeoutMillis: 10_000 });
  await client.connect();
  return client;
}

export async function acquireRunLock(client) {
  const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [ADVISORY_LOCK_KEY]);
  return rows[0].ok === true;
}

export async function startRun(client, source) {
  const { rows } = await client.query(
    `INSERT INTO load_runs (source, status) VALUES ($1, 'running') RETURNING id`,
    [source],
  );
  return rows[0].id;
}

export async function finishRun(client, runId, { status, apiCalls, inserted, updated, rejected, error = null }) {
  await client.query(
    `UPDATE load_runs
        SET finished_at = CURRENT_TIMESTAMP, status = $2, api_calls = $3,
            rows_inserted = $4, rows_updated = $5, rows_rejected = $6, error = $7
      WHERE id = $1`,
    [runId, status, apiCalls, inserted, updated, rejected, error],
  );
}

export async function recordItem(client, runId, item) {
  await client.query(
    `INSERT INTO load_run_items (run_id, ticker, status, rows_inserted, rows_updated, rows_rejected, message)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [runId, item.ticker, item.status, item.inserted ?? 0, item.updated ?? 0, item.rejected ?? 0, item.message ?? null],
  );
}

export async function recentlyLoadedTickers(client, hours) {
  if (!(hours > 0)) return new Set();
  const { rows } = await client.query(
    `SELECT DISTINCT i.ticker
       FROM load_run_items i
       JOIN load_runs r ON r.id = i.run_id
      WHERE i.status = 'success'
        AND r.source = 'alpha_vantage'
        AND r.started_at > CURRENT_TIMESTAMP - ($1::numeric * INTERVAL '1 hour')`,
    [hours],
  );
  return new Set(rows.map((r) => r.ticker));
}

export async function upsertCompanies(client, companies) {
  for (const c of companies) {
    await client.query(
      `INSERT INTO companies (ticker, name, sector)
       VALUES ($1, $2, $3)
       ON CONFLICT (ticker) DO UPDATE
          SET name = EXCLUDED.name, sector = EXCLUDED.sector, updated_at = CURRENT_TIMESTAMP
        WHERE (companies.name, companies.sector) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.sector)`,
      [c.ticker, c.name, c.sector],
    );
  }
}

export async function upsertPricesAndRecord(client, runId, ticker, rows, item) {
  await client.query('BEGIN');
  try {
    let inserted = 0;
    let updated = 0;

    if (rows.length > 0) {
      const result = await client.query(
        `INSERT INTO daily_stock_prices
                (ticker, trade_date, open_price, high_price, low_price, close_price, volume)
         SELECT $1, t.d, t.o, t.h, t.l, t.c, t.v
           FROM unnest($2::date[], $3::numeric[], $4::numeric[], $5::numeric[], $6::numeric[], $7::bigint[])
                AS t(d, o, h, l, c, v)
         ON CONFLICT (ticker, trade_date) DO UPDATE
            SET open_price = EXCLUDED.open_price,
                high_price = EXCLUDED.high_price,
                low_price = EXCLUDED.low_price,
                close_price = EXCLUDED.close_price,
                volume = EXCLUDED.volume,
                updated_at = CURRENT_TIMESTAMP
          WHERE (daily_stock_prices.open_price, daily_stock_prices.high_price, daily_stock_prices.low_price,
                 daily_stock_prices.close_price, daily_stock_prices.volume)
                IS DISTINCT FROM
                (EXCLUDED.open_price, EXCLUDED.high_price, EXCLUDED.low_price, EXCLUDED.close_price, EXCLUDED.volume)
         RETURNING (xmax = 0) AS was_insert`,
        [
          ticker,
          rows.map((r) => r.tradeDate),
          rows.map((r) => r.open),
          rows.map((r) => r.high),
          rows.map((r) => r.low),
          rows.map((r) => r.close),
          rows.map((r) => r.volume),
        ],
      );
      inserted = result.rows.filter((r) => r.was_insert).length;
      updated = result.rows.length - inserted;
    }

    await recordItem(client, runId, { ...item, ticker, inserted, updated });
    await client.query('COMMIT');
    return { inserted, updated };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

export async function refreshTradingDays(client) {
  await client.query(
    `INSERT INTO trading_days (trade_date, ticker_count)
     SELECT trade_date, count(*) FROM daily_stock_prices GROUP BY trade_date
     ON CONFLICT (trade_date) DO UPDATE SET ticker_count = EXCLUDED.ticker_count
      WHERE trading_days.ticker_count IS DISTINCT FROM EXCLUDED.ticker_count`,
  );
}

export async function readAllPrices(client) {
  const { rows } = await client.query(
    `SELECT ticker, to_char(trade_date, 'YYYY-MM-DD') AS trade_date,
            open_price, high_price, low_price, close_price, volume
       FROM daily_stock_prices
      ORDER BY ticker, trade_date`,
  );
  return rows;
}
