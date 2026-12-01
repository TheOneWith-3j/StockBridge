import test from 'node:test';
import assert from 'node:assert/strict';
import {
  register,
  heartbeat,
  deregister,
  find,
  list,
  search,
  applySnapshot,
  snapshot,
} from '../src/store.js';

function resetStore() {
  applySnapshot([]);
}

test('register and find: stores service as healthy with required fields', () => {
  resetStore();
  const entry = register({
    serviceId: 's1-historical-lookup',
    name: 'Historical Stock Lookup',
    description: 'Daily OHLCV lookup',
    url: 'http://localhost:5001',
  });

  assert.equal(entry.serviceId, 's1-historical-lookup');
  assert.equal(entry.status, 'healthy');
  assert.equal(find('s1-historical-lookup')?.url, 'http://localhost:5001');
});

test('register: throws when required fields are missing', () => {
  resetStore();
  assert.throws(() => register({ serviceId: 's1' }), /required/i);
});

test('search: filters by serviceId, name, and description case-insensitively', () => {
  resetStore();
  register({
    serviceId: 's1-historical-lookup',
    name: 'Historical Stock Lookup',
    description: 'Daily OHLCV prices',
    url: 'http://localhost:5001',
  });
  register({
    serviceId: 's2-roi-calculator',
    name: 'Stock ROI Calculator',
    description: 'Return on investment math',
    url: 'http://localhost:5002',
  });

  assert.equal(search('').length, 2);
  assert.equal(search('roi').length, 1);
  assert.equal(search('OHLCV')[0].serviceId, 's1-historical-lookup');
});

test('heartbeat and deregister: updates lease and removes service', () => {
  resetStore();
  register({
    serviceId: 's3-company-comparison',
    name: 'Company Comparison',
    url: 'http://localhost:5003',
  });

  assert.ok(heartbeat('s3-company-comparison'));
  assert.equal(heartbeat('non-existent'), null);

  assert.equal(deregister('s3-company-comparison'), true);
  assert.equal(find('s3-company-comparison'), null);
  assert.equal(list().length, 0);
});

test('applySnapshot and snapshot: replaces catalog state cleanly', () => {
  resetStore();
  register({ serviceId: 'old-svc', name: 'Old', url: 'http://localhost:9999' });

  applySnapshot([
    { serviceId: 's7-moving-average', name: 'Moving Average', url: 'http://localhost:5007', status: 'healthy' },
  ]);

  const snap = snapshot();
  assert.equal(snap.length, 1);
  assert.equal(snap[0].serviceId, 's7-moving-average');
});
