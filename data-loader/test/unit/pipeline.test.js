import test from 'node:test';
import assert from 'node:assert/strict';
import { runLoad } from '../../src/pipeline.js';
import {
  createFakeStore,
  dailyBody,
  GOOD_DAYS,
  RATE_LIMIT_BODY,
  INVALID_SYMBOL_BODY,
  jsonResponse,
  silentLog,
} from './helpers.js';

const NOW = new Date('2026-11-07T01:00:00Z');
const noSleep = async () => {};

function makeConfig(tickers) {
  return {
    apiKey: 'test-key',
    outputSize: 'compact',
    dailyLimit: 25,
    requestDelayMs: 0,
    maxRetries: 2,
    skipIfLoadedWithinHours: 12,
    tickers: tickers.map((ticker) => ({ ticker, name: ticker, sector: 'Test' })),
  };
}

function fakeFetch(bodies) {
  const calls = [];
  const fetchImpl = async (url) => {
    const symbol = new URL(url).searchParams.get('symbol');
    calls.push(symbol);
    return jsonResponse(bodies[symbol]);
  };
  return { fetchImpl, calls };
}

function run(store, config, fetchImpl, options = {}) {
  return runLoad({ client: {}, config, log: silentLog, store, fetchImpl, sleep: noSleep, now: NOW, ...options });
}

test('happy path: all tickers stored, run recorded as success', async () => {
  const store = createFakeStore();
  const { fetchImpl, calls } = fakeFetch({ AAA: dailyBody('AAA', GOOD_DAYS), BBB: dailyBody('BBB', GOOD_DAYS) });

  const result = await run(store, makeConfig(['AAA', 'BBB']), fetchImpl);

  assert.equal(result.status, 'success');
  assert.equal(result.inserted, 6);
  assert.equal(result.updated, 0);
  assert.equal(result.apiCalls, 2);
  assert.deepEqual(calls, ['AAA', 'BBB']);
  assert.equal(store.state.prices.size, 6);
  assert.equal(store.state.runs[0].status, 'success');
  assert.equal(store.state.tradingDaysRefreshed, 1);
});

test('idempotent: loading the same data twice inserts and updates nothing', async () => {
  const store = createFakeStore();
  const bodies = { AAA: dailyBody('AAA', GOOD_DAYS) };

  await run(store, makeConfig(['AAA']), fakeFetch(bodies).fetchImpl);
  const second = await run(store, makeConfig(['AAA']), fakeFetch(bodies).fetchImpl);

  assert.equal(second.status, 'success');
  assert.equal(second.inserted, 0);
  assert.equal(second.updated, 0);
  assert.equal(store.state.prices.size, 3);
});

test('a corrected value is updated, not duplicated', async () => {
  const store = createFakeStore();
  await run(store, makeConfig(['AAA']), fakeFetch({ AAA: dailyBody('AAA', GOOD_DAYS) }).fetchImpl);

  const corrected = GOOD_DAYS.map((d) => [...d]);
  corrected[2][4] = '103.7500';
  const second = await run(store, makeConfig(['AAA']), fakeFetch({ AAA: dailyBody('AAA', corrected) }).fetchImpl);

  assert.equal(second.inserted, 0);
  assert.equal(second.updated, 1);
  assert.equal(store.state.prices.get('AAA|2026-11-04').close, '103.7500');
});

test('rate limit stops the run at once and marks it partial', async () => {
  const store = createFakeStore();
  const { fetchImpl, calls } = fakeFetch({
    AAA: dailyBody('AAA', GOOD_DAYS),
    BBB: RATE_LIMIT_BODY,
    CCC: dailyBody('CCC', GOOD_DAYS),
  });

  const result = await run(store, makeConfig(['AAA', 'BBB', 'CCC']), fetchImpl);

  assert.equal(result.status, 'partial');
  assert.deepEqual(calls, ['AAA', 'BBB']);
  assert.match(result.stopReason, /rate limited/);
  assert.equal(store.state.items.find((i) => i.ticker === 'BBB').status, 'rate_limited');
  assert.equal(store.state.prices.size, 3);
});

test('rate limit on the first ticker with nothing stored is a failed run', async () => {
  const store = createFakeStore();
  const result = await run(store, makeConfig(['AAA', 'BBB']), fakeFetch({ AAA: RATE_LIMIT_BODY }).fetchImpl);
  assert.equal(result.status, 'failed');
  assert.equal(result.apiCalls, 1);
});

test('an invalid symbol is skipped and the rest still load', async () => {
  const store = createFakeStore();
  const { fetchImpl } = fakeFetch({ AAA: INVALID_SYMBOL_BODY, BBB: dailyBody('BBB', GOOD_DAYS) });

  const result = await run(store, makeConfig(['AAA', 'BBB']), fetchImpl);

  assert.equal(result.status, 'partial');
  assert.equal(store.state.items.find((i) => i.ticker === 'AAA').status, 'invalid_symbol');
  assert.equal(store.state.prices.size, 3);
});

test('bad rows are rejected and counted, good rows from the same ticker are stored', async () => {
  const store = createFakeStore();
  const days = [
    ...GOOD_DAYS,
    ['2026-11-05', '0.0000', '0.0000', '0.0000', '0.0000', '0'],
    ['2026-11-06', '105.0000', '104.0000', '106.0000', '105.0000', '900000'],
  ];

  const result = await run(store, makeConfig(['AAA']), fakeFetch({ AAA: dailyBody('AAA', days) }).fetchImpl);

  assert.equal(result.inserted, 3);
  assert.equal(result.rejected, 2);
  assert.equal(store.state.prices.has('AAA|2026-11-05'), false);
});

test('tickers loaded by a recent run are skipped without an API call', async () => {
  const store = createFakeStore({ recentlyLoaded: ['AAA'] });
  const { fetchImpl, calls } = fakeFetch({ BBB: dailyBody('BBB', GOOD_DAYS) });

  const result = await run(store, makeConfig(['AAA', 'BBB']), fetchImpl);

  assert.equal(result.status, 'success');
  assert.deepEqual(calls, ['BBB']);
  assert.equal(store.state.items.find((i) => i.ticker === 'AAA').status, 'skipped');
});

test('force refresh loads a ticker despite a recent successful run', async () => {
  const store = createFakeStore({ recentlyLoaded: ['AAA'] });
  const { fetchImpl, calls } = fakeFetch({ AAA: dailyBody('AAA', GOOD_DAYS) });

  const result = await run(store, makeConfig(['AAA']), fetchImpl, { forceRefresh: true });

  assert.equal(result.status, 'success');
  assert.equal(result.apiCalls, 1);
  assert.deepEqual(calls, ['AAA']);
  assert.equal(store.state.items.find((i) => i.ticker === 'AAA').status, 'success');
});

test('three failures in a row stop the run to protect the daily quota', async () => {
  const store = createFakeStore();
  const { fetchImpl, calls } = fakeFetch({
    AAA: INVALID_SYMBOL_BODY,
    BBB: INVALID_SYMBOL_BODY,
    CCC: INVALID_SYMBOL_BODY,
    DDD: dailyBody('DDD', GOOD_DAYS),
  });

  const result = await run(store, makeConfig(['AAA', 'BBB', 'CCC', 'DDD']), fetchImpl);

  assert.equal(result.status, 'failed');
  assert.deepEqual(calls, ['AAA', 'BBB', 'CCC']);
});

test('a second run cannot start while another holds the lock', async () => {
  const store = createFakeStore({ lockAvailable: false });
  const { fetchImpl, calls } = fakeFetch({ AAA: dailyBody('AAA', GOOD_DAYS) });

  const result = await run(store, makeConfig(['AAA']), fetchImpl);

  assert.equal(result.status, 'failed');
  assert.equal(calls.length, 0);
  assert.equal(store.state.runs.length, 0);
});
