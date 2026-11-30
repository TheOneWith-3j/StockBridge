import test from 'node:test';
import assert from 'node:assert/strict';
import { LRUCache } from '../src/cache/lruCache.js';
import { getHistoricalPrices, getHealthStatus } from '../src/controllers/historicalController.js';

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

test('LRUCache: evicts least recently used entry when capacity is reached', () => {
  const cache = new LRUCache(2, 60_000);
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1);
  cache.set('c', 3);
  assert.equal(cache.get('b'), null);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);
});

test('getHistoricalPrices: rejects missing params, invalid ticker, bad date, and reversed range', async () => {
  const missing = mockRes();
  await getHistoricalPrices({ query: { ticker: 'AAPL' } }, missing);
  assert.equal(missing.statusCode, 400);

  const badTicker = mockRes();
  await getHistoricalPrices({ query: { ticker: 'AAPL$', startDate: '2026-10-01', endDate: '2026-11-10' } }, badTicker);
  assert.equal(badTicker.statusCode, 400);

  const badDate = mockRes();
  await getHistoricalPrices({ query: { ticker: 'AAPL', startDate: '2026-02-30', endDate: '2026-11-10' } }, badDate);
  assert.equal(badDate.statusCode, 400);

  const reversed = mockRes();
  await getHistoricalPrices({ query: { ticker: 'AAPL', startDate: '2026-11-10', endDate: '2026-10-01' } }, reversed);
  assert.equal(reversed.statusCode, 400);
});

test('getHealthStatus: returns healthy metadata for s1-historical-lookup', () => {
  const res = mockRes();
  getHealthStatus({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'healthy');
  assert.equal(res.body.serviceId, 's1-historical-lookup');
});
