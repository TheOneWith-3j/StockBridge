import { fetchDaily } from './alphaVantage.js';
import { validateSeries, findSuspectJumps } from './validate.js';

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_CONSECUTIVE_FAILURES = 3;

export async function storeTicker({ client, store, runId, ticker, rows, now, log }) {
  const { valid, rejected, heldBack } = validateSeries(rows, { now });
  const jumps = findSuspectJumps(valid);

  const notes = [];
  if (rejected.length) {
    notes.push(`rejected ${rejected.length}: ${rejected.slice(0, 5).map((r) => `${r.tradeDate} (${r.reason})`).join('; ')}`);
    log.warn('rows_rejected', { ticker, count: rejected.length, sample: rejected.slice(0, 5) });
  }
  if (heldBack.length) notes.push(`held back unfinished day ${heldBack.join(', ')}`);
  if (jumps.length) {
    notes.push(`close moved more than 40% on ${jumps.join(', ')}: check for a stock split`);
    log.warn('suspect_price_jump', { ticker, dates: jumps });
  }

  const status = valid.length > 0 ? 'success' : 'failed';
  const { inserted, updated } = await store.upsertPricesAndRecord(client, runId, ticker, valid, {
    status,
    rejected: rejected.length,
    message: notes.join(' | ') || (valid.length === 0 ? 'no valid rows' : null),
  });

  log.info('ticker_stored', { ticker, status, inserted, updated, rejected: rejected.length });
  return { status, inserted, updated, rejected: rejected.length };
}

export async function runLoad({
  client,
  config,
  log,
  store,
  fetchImpl = fetch,
  sleep = defaultSleep,
  now = new Date(),
  forceRefresh = false,
}) {
  if (!(await store.acquireRunLock(client))) {
    log.error('run_locked', { message: 'Another loader run is in progress' });
    return { runId: null, status: 'failed', error: 'another run is in progress' };
  }

  const runId = await store.startRun(client, 'alpha_vantage');
  const totals = { apiCalls: 0, inserted: 0, updated: 0, rejected: 0 };
  const counts = { success: 0, skipped: 0, problem: 0 };
  let stopReason = null;
  let consecutiveFailures = 0;
  let fetchedOnce = false;

  log.info('run_started', { runId, tickers: config.tickers.length, outputSize: config.outputSize });

  try {
    await store.upsertCompanies(client, config.tickers);
    const alreadyLoaded = forceRefresh
      ? new Set()
      : await store.recentlyLoadedTickers(client, config.skipIfLoadedWithinHours);

    for (const { ticker } of config.tickers) {
      if (alreadyLoaded.has(ticker)) {
        await store.recordItem(client, runId, { ticker, status: 'skipped', message: 'already loaded by a recent run' });
        counts.skipped += 1;
        log.info('ticker_skipped', { ticker });
        continue;
      }

      if (totals.apiCalls >= config.dailyLimit) {
        stopReason = `daily request budget of ${config.dailyLimit} used up`;
        break;
      }

      if (fetchedOnce) await sleep(config.requestDelayMs);
      fetchedOnce = true;

      const { result, calls } = await fetchDaily({
        ticker,
        apiKey: config.apiKey,
        outputSize: config.outputSize,
        maxRetries: config.maxRetries,
        fetchImpl,
        sleep,
        log,
      });
      totals.apiCalls += calls;

      if (result.kind === 'rate_limited') {
        await store.recordItem(client, runId, { ticker, status: 'rate_limited', message: result.message });
        counts.problem += 1;
        stopReason = `rate limited by Alpha Vantage at ${ticker}`;
        log.error('rate_limited', { ticker, message: result.message });
        break;
      }

      if (result.kind !== 'data') {
        const status = result.kind === 'invalid_symbol' ? 'invalid_symbol' : 'failed';
        await store.recordItem(client, runId, { ticker, status, message: result.message });
        counts.problem += 1;
        consecutiveFailures += 1;
        log.error('ticker_failed', { ticker, status, message: result.message });
        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          stopReason = `${MAX_CONSECUTIVE_FAILURES} tickers failed in a row`;
          break;
        }
        continue;
      }

      const stored = await storeTicker({ client, store, runId, ticker, rows: result.rows, now, log });
      totals.inserted += stored.inserted;
      totals.updated += stored.updated;
      totals.rejected += stored.rejected;
      if (stored.status === 'success') {
        counts.success += 1;
        consecutiveFailures = 0;
      } else {
        counts.problem += 1;
        consecutiveFailures += 1;
      }
    }

    await store.refreshTradingDays(client);

    let status;
    if (counts.problem === 0 && !stopReason) status = 'success';
    else if (counts.success > 0 || counts.skipped > 0) status = 'partial';
    else status = 'failed';

    await store.finishRun(client, runId, { status, ...totals, error: stopReason });
    log.info('run_finished', { runId, status, ...totals, ...counts, stopReason });
    return { runId, status, ...totals, stopReason };
  } catch (err) {
    const message = err?.message ?? String(err);
    log.error('run_crashed', { runId, error: message });
    try {
      await store.finishRun(client, runId, { status: 'failed', ...totals, error: message });
    } catch (finishErr) {
      log.error('run_finish_failed', { runId, error: finishErr?.message ?? String(finishErr) });
    }
    return { runId, status: 'failed', ...totals, error: message };
  }
}
