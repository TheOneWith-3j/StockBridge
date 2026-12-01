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
  cache.set('AAPL:2026-10-01:2026-11-30', { trend: 'Bullish (Uptrend)' });
  assert.equal(cache.get('AAPL:2026-10-01:2026-11-30').trend, 'Bullish (Uptrend)');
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
