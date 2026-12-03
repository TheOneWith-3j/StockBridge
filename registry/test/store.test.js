import test from 'node:test';
import assert from 'node:assert/strict';
import {
  register,
  heartbeat,
  deregister,
  find,
  list,
  search,
  mergeSnapshot,
  snapshot,
  sweep,
  clear,
  TTL_MS,
  EVICT_AFTER_MS,
} from '../src/store.js';

const S1 = {
  serviceId: 's1-historical-lookup',
  name: 'Historical Stock Lookup',
  description: 'Daily OHLCV prices',
  url: 'http://localhost:5001',
};
const S2 = {
  serviceId: 's2-roi-calculator',
  name: 'Stock ROI Calculator',
  description: 'Return on investment math',
  url: 'http://localhost:5002',
};

test.beforeEach(() => clear());

test('register and find: stores service as healthy with required fields', () => {
  const entry = register(S1);

  assert.equal(entry.serviceId, 's1-historical-lookup');
  assert.equal(entry.status, 'healthy');
  assert.equal(find('s1-historical-lookup')?.url, 'http://localhost:5001');
});

test('register: throws when required fields are missing', () => {
  assert.throws(() => register({ serviceId: 's1' }), /required/i);
  assert.throws(() => register(undefined), /required/i);
});

test('register: keeps the original registeredAt on re-registration', () => {
  const first = register(S1, 1_000);
  const again = register(S1, 5_000);
  assert.equal(again.registeredAt, first.registeredAt);
  assert.equal(again.lastHeartbeat, 5_000);
});

test('search: filters by serviceId, name, and description case-insensitively', () => {
  register(S1);
  register(S2);

  assert.equal(search('').length, 2);
  assert.equal(search('roi').length, 1);
  assert.equal(search('OHLCV')[0].serviceId, 's1-historical-lookup');
});

test('search: every term of a multi-word query must match', () => {
  register(S1);
  register(S2);

  assert.deepEqual(search('stock lookup').map((s) => s.serviceId), ['s1-historical-lookup']);
  assert.equal(search('stock').length, 2);
  assert.equal(search('roi ohlcv').length, 0);
});

test('search: leaves out unhealthy services', () => {
  register(S1, 0);
  register(S2, TTL_MS);
  sweep(TTL_MS + 1);

  assert.deepEqual(search('').map((s) => s.serviceId), ['s2-roi-calculator']);
});

test('heartbeat and deregister: updates lease and removes service', () => {
  register(S1);

  assert.ok(heartbeat('s1-historical-lookup'));
  assert.equal(heartbeat('non-existent'), null);

  assert.equal(deregister('s1-historical-lookup'), true);
  assert.equal(find('s1-historical-lookup'), null);
  assert.equal(list().length, 0);
});

test('sweep: marks silent services unhealthy, then evicts them', () => {
  register(S1, 0);

  sweep(TTL_MS + 1);
  assert.equal(find(S1.serviceId).status, 'unhealthy');
  assert.equal(list().length, 0);
  assert.equal(list({ includeUnhealthy: true }).length, 1);

  heartbeat(S1.serviceId, TTL_MS + 2);
  assert.equal(find(S1.serviceId).status, 'healthy');

  sweep(TTL_MS + 2 + EVICT_AFTER_MS + 1);
  assert.equal(find(S1.serviceId), null);
});

test('mergeSnapshot: adds services the peer knows about', () => {
  const now = 100_000;
  const changed = mergeSnapshot([{ ...S1, lastHeartbeat: now - 1_000, status: 'healthy' }], now);

  assert.deepEqual(changed, ['s1-historical-lookup']);
  assert.equal(find(S1.serviceId).lastHeartbeat, now - 1_000);
});

test('mergeSnapshot: an empty peer catalog does not wipe local services', () => {
  register(S1, 100_000);
  register(S2, 100_000);

  mergeSnapshot([], 101_000);

  assert.equal(snapshot().length, 2);
});

test('mergeSnapshot: keeps the newer heartbeat when both sides know a service', () => {
  register(S1, 50_000);

  mergeSnapshot([{ ...S1, url: 'http://stale', lastHeartbeat: 40_000 }], 55_000);
  assert.equal(find(S1.serviceId).url, 'http://localhost:5001');

  mergeSnapshot([{ ...S1, url: 'http://moved', lastHeartbeat: 54_000 }], 55_000);
  assert.equal(find(S1.serviceId).url, 'http://moved');
  assert.equal(find(S1.serviceId).lastHeartbeat, 54_000);
});

test('mergeSnapshot: does not resurrect a service deregistered after its last heartbeat', () => {
  register(S1, 10_000);
  deregister(S1.serviceId, 12_000);

  mergeSnapshot([{ ...S1, lastHeartbeat: 10_000 }], 13_000);
  assert.equal(find(S1.serviceId), null);

  mergeSnapshot([{ ...S1, lastHeartbeat: 14_000 }], 15_000);
  assert.ok(find(S1.serviceId), 'a heartbeat newer than the deregistration is accepted');
});

test('mergeSnapshot: ignores malformed and already-expired entries', () => {
  const now = 200_000;
  const changed = mergeSnapshot(
    [
      { serviceId: 'missing-url', name: 'x', lastHeartbeat: now },
      { ...S1, lastHeartbeat: 'not-a-number' },
      { ...S2, lastHeartbeat: now - EVICT_AFTER_MS - 1 },
    ],
    now,
  );

  assert.deepEqual(changed, []);
  assert.equal(snapshot().length, 0);
  assert.deepEqual(mergeSnapshot(null, now), []);
});

test('mergeSnapshot: recomputes health from the heartbeat age', () => {
  const now = 300_000;
  mergeSnapshot([{ ...S1, status: 'healthy', lastHeartbeat: now - TTL_MS - 1 }], now);
  assert.equal(find(S1.serviceId).status, 'unhealthy');
});
