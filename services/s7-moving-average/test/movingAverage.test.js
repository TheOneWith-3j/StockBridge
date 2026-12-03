import test from 'node:test';
import assert from 'node:assert/strict';
import { LRUCache } from '../src/cache/lruCache.js';
import { getMovingAverages, getHealthStatus } from '../src/controllers/movingAverageController.js';

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('LRUCache: stores, retrieves, and clears entries', () => {
  const cache = new LRUCache(5, 60_000);
  cache.set('AAPL:2026-10-01:2026-11-30', { trend: 'Uptrend' });
  assert.equal(cache.get('AAPL:2026-10-01:2026-11-30').trend, 'Uptrend');
  cache.clear();
  assert.equal(cache.get('AAPL:2026-10-01:2026-11-30'), null);
});

test('getMovingAverages: rejects missing params, invalid ticker, invalid calendar date, and reversed range', async () => {
  const missing = mockRes();
  await getMovingAverages({ query: { ticker: 'AAPL' } }, missing);
  assert.equal(missing.statusCode, 400);

  const badTicker = mockRes();
  await getMovingAverages({ query: { ticker: '123$BAD', startDate: '2026-10-01', endDate: '2026-11-30' } }, badTicker);
  assert.equal(badTicker.statusCode, 400);

  const badDate = mockRes();
  await getMovingAverages({ query: { ticker: 'AAPL', startDate: '2026-02-30', endDate: '2026-11-30' } }, badDate);
  assert.equal(badDate.statusCode, 400);

  const reversed = mockRes();
  await getMovingAverages({ query: { ticker: 'AAPL', startDate: '2026-11-30', endDate: '2026-10-01' } }, reversed);
  assert.equal(reversed.statusCode, 400);
});

test('getHealthStatus: returns healthy metadata for s7-moving-average', () => {
  const res = mockRes();
  getHealthStatus({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'healthy');
  assert.equal(res.body.serviceId, 's7-moving-average');
});

import {
  simpleMovingAverage,
  classifyTrend,
  buildSeries,
  lookbackNotice,
  Trend,
} from '../src/lib/movingAverage.js';

function tradingDays(count, close = (i) => 100 + i) {
  const rows = [];
  const day = new Date(Date.UTC(2026, 0, 1));
  for (let i = 0; i < count; i++) {
    rows.push({ trade_date: day.toISOString().slice(0, 10), close_price: String(close(i)) });
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return rows;
}

test('simpleMovingAverage: averages the window ending at the index, null without enough history', () => {
  const values = [1, 2, 3, 4, 5];
  assert.equal(simpleMovingAverage(values, 3, 4), 4);
  assert.equal(simpleMovingAverage(values, 3, 1), null);
});

test('classifyTrend: follows FR3 (20-day vs 50-day with a 1% sideways band)', () => {
  assert.equal(classifyTrend(102, 100), Trend.UP);
  assert.equal(classifyTrend(98, 100), Trend.DOWN);
  assert.equal(classifyTrend(100.9, 100), Trend.SIDEWAYS);
  assert.equal(classifyTrend(99.1, 100), Trend.SIDEWAYS);
  assert.equal(classifyTrend(100, null), Trend.INSUFFICIENT);
});

test('buildSeries: uses lookback rows before the range for the averages', () => {
  const rows = tradingDays(60);
  const series = buildSeries(rows, rows[49].trade_date, rows[59].trade_date);

  assert.equal(series.length, 11);
  assert.equal(series[0].trade_date, rows[49].trade_date);
  // closes 100..149 -> mean 124.5; closes 130..149 -> mean 139.5
  assert.equal(series[0].sma50, 124.5);
  assert.equal(series[0].sma20, 139.5);
  assert.equal(lookbackNotice(series), null);
});

test('lookbackNotice: explains days without a 50-day average (FR2.2)', () => {
  const rows = tradingDays(55);
  const series = buildSeries(rows, rows[40].trade_date, rows[54].trade_date);

  assert.equal(series[0].sma50, null);
  assert.notEqual(series.at(-1).sma50, null);
  assert.match(lookbackNotice(series), /needs 50 trading days of price history/);
});
