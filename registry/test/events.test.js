import test from 'node:test';
import assert from 'node:assert/strict';
import { subscribe, EventType } from '../src/events.js';
import { clear, register, heartbeat, deregister, sweep, mergeSnapshot, TTL_MS, EVICT_AFTER_MS } from '../src/store.js';

const S1 = { serviceId: 's1', name: 'Historical Stock Lookup', url: 'http://localhost:5001' };

function record() {
  const events = [];
  const unsubscribe = subscribe((e) => events.push(e));
  return { events, types: () => events.map((e) => e.type), unsubscribe };
}

test.beforeEach(() => clear());

test('publishes the full lifecycle of a service', () => {
  const log = record();

  register(S1, 0);
  heartbeat(S1.serviceId, 1_000);
  sweep(1_000 + TTL_MS + 1);
  heartbeat(S1.serviceId, 1_000 + TTL_MS + 2);
  deregister(S1.serviceId);
  log.unsubscribe();

  assert.deepEqual(log.types(), [
    EventType.REGISTERED,
    EventType.UNHEALTHY,
    EventType.HEALTHY,
    EventType.DEREGISTERED,
  ]);
  assert.equal(log.events[0].service.url, 'http://localhost:5001');
  assert.ok(log.events[1].id > log.events[0].id, 'event ids increase');
});

test('routine heartbeats and repeat registrations publish nothing', () => {
  register(S1, 0);
  const log = record();

  heartbeat(S1.serviceId, 1_000);
  register(S1, 2_000);
  deregister('unknown-service');
  log.unsubscribe();

  assert.deepEqual(log.types(), []);
});

test('a changed URL is published as a new registration', () => {
  register(S1, 0);
  const log = record();

  register({ ...S1, url: 'https://s1.example.com' }, 1_000);
  log.unsubscribe();

  assert.deepEqual(log.types(), [EventType.REGISTERED]);
});

test('eviction is published', () => {
  register(S1, 0);
  const log = record();

  sweep(EVICT_AFTER_MS + 1);
  log.unsubscribe();

  assert.deepEqual(log.types(), [EventType.EVICTED]);
});

test('services learned from the peer are published', () => {
  const log = record();

  mergeSnapshot([{ ...S1, lastHeartbeat: 9_000 }], 10_000);
  mergeSnapshot([{ ...S1, lastHeartbeat: 9_500 }], 10_000);
  log.unsubscribe();

  assert.deepEqual(log.types(), [EventType.REGISTERED]);
});

test('a failing subscriber does not block the others', () => {
  const stopBroken = subscribe(() => {
    throw new Error('boom');
  });
  const log = record();
  const originalError = console.error;
  console.error = () => {};

  try {
    register(S1, 0);
  } finally {
    console.error = originalError;
    stopBroken();
    log.unsubscribe();
  }

  assert.deepEqual(log.types(), [EventType.REGISTERED]);
});
