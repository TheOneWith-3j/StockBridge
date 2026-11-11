import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { loadConfig } from '../../src/config.js';
import * as store from '../../src/db.js';

const enabled = process.env.RUN_DB_TESTS === '1';
const opts = { skip: enabled ? false : 'set RUN_DB_TESTS=1 (npm run test:db) to run database tests' };

const TICKER = 'ZZTESTA';
const ROWS = [
  { tradeDate: '2001-01-02', open: '10.0000', high: '11.0000', low: '9.5000', close: '10.5000', volume: '1000' },
  { tradeDate: '2001-01-03', open: '10.5000', high: '12.0000', low: '10.0000', close: '11.5000', volume: '2000' },
];

let writer;
let reader;

test.before(async () => {
  if (!enabled) return;
  const config = loadConfig({ requireApiKey: false });
  writer = await store.connect(config.db);
  reader = new pg.Client({
    ...config.db,
    user: process.env.DB_USER_RO ?? 'stock_reader',
    password: process.env.DB_PASSWORD_RO,
  });
  await reader.connect();
  await store.upsertCompanies(writer, [
    { ticker: TICKER, name: 'Integration Test A', sector: 'Test' },
    { ticker: 'ZZTESTB', name: 'Integration Test B', sector: 'Test' },
  ]);
});

test.after(async () => {
  await writer?.end();
  await reader?.end();
});

test('upsert is idempotent: the second identical load changes nothing', opts, async () => {
  const runId = await store.startRun(writer, 'integration_test');
  await store.upsertPricesAndRecord(writer, runId, TICKER, ROWS, { status: 'success' });

  const runId2 = await store.startRun(writer, 'integration_test');
  const again = await store.upsertPricesAndRecord(writer, runId2, TICKER, ROWS, { status: 'success' });
  assert.deepEqual(again, { inserted: 0, updated: 0 });

  const { rows } = await writer.query('SELECT count(*)::int AS n FROM daily_stock_prices WHERE ticker = $1', [TICKER]);
  assert.equal(rows[0].n, 2);
});

test('a changed value is updated in place', opts, async () => {
  const runId = await store.startRun(writer, 'integration_test');
  const changed = [{ ...ROWS[1], close: '11.7500' }];
  const first = await store.upsertPricesAndRecord(writer, runId, 'ZZTESTB', [ROWS[1]], { status: 'success' });
  assert.ok(first.inserted + first.updated <= 1);

  const runId2 = await store.startRun(writer, 'integration_test');
  const result = await store.upsertPricesAndRecord(writer, runId2, 'ZZTESTB', changed, { status: 'success' });
  assert.deepEqual(result, { inserted: 0, updated: 1 });

  const runId3 = await store.startRun(writer, 'integration_test');
  await store.upsertPricesAndRecord(writer, runId3, 'ZZTESTB', [ROWS[1]], { status: 'success' });
});

test('the database itself rejects zero prices and high below low', opts, async () => {
  const insert = (o, h, l, c) =>
    writer.query(
      `INSERT INTO daily_stock_prices (ticker, trade_date, open_price, high_price, low_price, close_price, volume)
       VALUES ($1, '2001-02-01', $2, $3, $4, $5, 1)`,
      [TICKER, o, h, l, c],
    );
  await assert.rejects(insert(0, 0, 0, 0), /chk_positive_prices/);
  await assert.rejects(insert(10, 9, 11, 10), /chk_price_spread|chk_price_bracket/);
  await assert.rejects(insert(20, 12, 9, 10), /chk_price_bracket/);
});

test('trading_days is rebuilt from stored prices', opts, async () => {
  await store.refreshTradingDays(writer);
  const { rows } = await writer.query(
    `SELECT to_char(max(trade_date), 'YYYY-MM-DD') AS d FROM trading_days WHERE trade_date <= '2001-01-07'`,
  );
  assert.equal(rows[0].d, '2001-01-03');
});

test('ASR5: stock_reader can read but cannot write', opts, async () => {
  const read = await reader.query('SELECT count(*)::int AS n FROM daily_stock_prices WHERE ticker = $1', [TICKER]);
  assert.equal(read.rows[0].n, 2);

  await assert.rejects(
    reader.query(
      `INSERT INTO daily_stock_prices (ticker, trade_date, open_price, high_price, low_price, close_price, volume)
       VALUES ($1, '2001-03-01', 1, 1, 1, 1, 1)`,
      [TICKER],
    ),
    /read-only transaction|permission denied/,
  );
  await assert.rejects(reader.query('UPDATE companies SET name = name'), /read-only transaction|permission denied/);
  await assert.rejects(reader.query('DELETE FROM daily_stock_prices'), /read-only transaction|permission denied/);
});

test('ASR5: stock_writer cannot delete or truncate', opts, async () => {
  await assert.rejects(writer.query('DELETE FROM daily_stock_prices WHERE ticker = $1', [TICKER]), /permission denied/);
  await assert.rejects(writer.query('TRUNCATE daily_stock_prices'), /permission denied/);
});
