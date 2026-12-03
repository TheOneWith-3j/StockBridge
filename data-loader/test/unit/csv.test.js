import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { seedFromCsv } from '../../src/csv.js';
import { createFakeStore, GOOD_DAYS, silentLog } from './helpers.js';

const HEADER =
  'ticker,trade_date,open_price,high_price,low_price,close_price,volume';

test('CSV seed writes only the selected ticker history', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'stockbridge-csv-seed-'));
  const file = join(directory, 'prices.csv');
  const rows = ['AAA', 'BBB'].flatMap((ticker) =>
    GOOD_DAYS.map((row) => [ticker, ...row].join(',')),
  );
  writeFileSync(file, `${[HEADER, ...rows].join('\n')}\n`);

  const store = createFakeStore();
  try {
    const result = await seedFromCsv({
      client: {},
      config: {
        tickers: [{ ticker: 'AAA', name: 'AAA', sector: 'Test' }],
        availableTickers: [
          { ticker: 'AAA', name: 'AAA', sector: 'Test' },
          { ticker: 'BBB', name: 'BBB', sector: 'Test' },
        ],
      },
      file,
      log: silentLog,
      store,
      now: new Date('2026-12-02T00:00:00Z'),
    });

    assert.equal(result.status, 'success');
    assert.equal(result.inserted, GOOD_DAYS.length);
    assert.deepEqual(store.state.companies, ['AAA']);
    assert.deepEqual([...store.state.prices.keys()], GOOD_DAYS.map(([date]) => `AAA|${date}`));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
