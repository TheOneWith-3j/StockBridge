import test from 'node:test';
import assert from 'node:assert/strict';
import { LRUCache } from '../src/cache/lruCache.js';
import { calculateROI, getHealthStatus } from '../src/controllers/roiController.js';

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

test('LRUCache: expires entries after TTL', async () => {
  const cache = new LRUCache(10, 15);
  cache.set('k1', { roi: 5 });
  assert.deepEqual(cache.get('k1'), { roi: 5 });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(cache.get('k1'), null);
});

test('calculateROI: validates missing params, invalid dates, and non-positive investment', async () => {
  const missing = mockRes();
  await calculateROI({ query: { ticker: 'AAPL' } }, missing);
  assert.equal(missing.statusCode, 400);

  const badDate = mockRes();
  await calculateROI({ query: { ticker: 'AAPL', startDate: '2026-02-30', endDate: '2026-11-10' } }, badDate);
  assert.equal(badDate.statusCode, 400);

  const negInv = mockRes();
  await calculateROI({ query: { ticker: 'AAPL', startDate: '2026-10-01', endDate: '2026-11-10', investment: '-100' } }, negInv);
  assert.equal(negInv.statusCode, 400);

  const nanInv = mockRes();
  await calculateROI({ query: { ticker: 'AAPL', startDate: '2026-10-01', endDate: '2026-11-10', investment: 'abc' } }, nanInv);
  assert.equal(nanInv.statusCode, 400);
});

test('getHealthStatus: returns healthy metadata for s2-roi-calculator', () => {
  const res = mockRes();
  getHealthStatus({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'healthy');
  assert.equal(res.body.serviceId, 's2-roi-calculator');
});
