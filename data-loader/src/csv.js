import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { storeTicker } from './pipeline.js';

const HEADER = 'ticker,trade_date,open_price,high_price,low_price,close_price,volume';

export async function exportCsv({ client, file, log, store }) {
  const rows = await store.readAllPrices(client);
  const lines = rows.map((r) =>
    [r.ticker, r.trade_date, r.open_price, r.high_price, r.low_price, r.close_price, r.volume].join(','),
  );
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${[HEADER, ...lines].join('\n')}\n`);
  log.info('export_finished', { file, rows: rows.length });
  return rows.length;
}

export function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines[0] !== HEADER) throw new Error(`Unexpected CSV header, expected: ${HEADER}`);

  const byTicker = new Map();
  for (const line of lines.slice(1)) {
    const [ticker, tradeDate, open, high, low, close, volume] = line.split(',');
    if (!byTicker.has(ticker)) byTicker.set(ticker, []);
    byTicker.get(ticker).push({ tradeDate, open, high, low, close, volume });
  }
  return byTicker;
}

export async function seedFromCsv({ client, config, file, log, store, now = new Date() }) {
  if (!(await store.acquireRunLock(client))) {
    log.error('run_locked', { message: 'Another loader run is in progress' });
    return { runId: null, status: 'failed' };
  }

  const byTicker = parseCsv(readFileSync(file, 'utf8'));
  const known = new Set(
    (config.availableTickers ?? config.tickers).map((c) => c.ticker),
  );
  const selected = new Set(config.tickers.map((c) => c.ticker));
  const runId = await store.startRun(client, 'seed_csv');
  const totals = { apiCalls: 0, inserted: 0, updated: 0, rejected: 0 };
  let problems = 0;

  try {
    await store.upsertCompanies(client, config.tickers);

    for (const [ticker, rows] of byTicker) {
      if (!known.has(ticker)) {
        await store.recordItem(client, runId, { ticker, status: 'skipped', message: 'not in tickers.json' });
        log.warn('ticker_skipped', { ticker, reason: 'not in tickers.json' });
        continue;
      }
      if (!selected.has(ticker)) continue;
      const stored = await storeTicker({ client, store, runId, ticker, rows, now, log });
      totals.inserted += stored.inserted;
      totals.updated += stored.updated;
      totals.rejected += stored.rejected;
      if (stored.status !== 'success') problems += 1;
    }

    await store.refreshTradingDays(client);
    const status = problems === 0 ? 'success' : 'partial';
    await store.finishRun(client, runId, { status, ...totals });
    log.info('seed_finished', { runId, status, ...totals });
    return { runId, status, ...totals };
  } catch (err) {
    const message = err?.message ?? String(err);
    log.error('seed_crashed', { runId, error: message });
    await store.finishRun(client, runId, { status: 'failed', ...totals, error: message }).catch(() => {});
    return { runId, status: 'failed', ...totals, error: message };
  }
}
