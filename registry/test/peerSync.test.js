import test from 'node:test';
import assert from 'node:assert/strict';
import { createPeerSync } from '../src/peerSync.js';
import { clear, find, register } from '../src/store.js';

const quietLogger = { log() {}, warn() {} };

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test.beforeEach(() => clear());

test('pull: merges the peer catalog and marks the peer reachable', async () => {
  const peerService = {
    serviceId: 's6-top-movers',
    name: 'Top Movers Search',
    url: 'http://localhost:5006',
    lastHeartbeat: Date.now(),
  };
  const sync = createPeerSync({
    peerUrl: 'http://peer',
    fetchImpl: async () => jsonResponse({ services: [peerService] }),
    logger: quietLogger,
  });

  const changed = await sync.pull();

  assert.deepEqual(changed, ['s6-top-movers']);
  assert.equal(sync.isPeerAlive(), true);
  assert.ok(find('s6-top-movers'));
});

test('pull: an unreachable peer leaves the local catalog untouched', async () => {
  register({ serviceId: 's1', name: 'S1', url: 'http://localhost:5001' });
  const sync = createPeerSync({
    peerUrl: 'http://peer',
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
    logger: quietLogger,
  });

  assert.deepEqual(await sync.pull(), []);
  assert.equal(sync.isPeerAlive(), false);
  assert.ok(find('s1'));
});

test('pull: treats an error status as an unreachable peer', async () => {
  const sync = createPeerSync({
    peerUrl: 'http://peer',
    fetchImpl: async () => jsonResponse({ error: 'boom' }, 503),
    logger: quietLogger,
  });

  await sync.pull();
  assert.equal(sync.isPeerAlive(), false);
});

test('replicate: only pushes while the peer is reachable', async () => {
  const calls = [];
  let peerUp = false;
  const sync = createPeerSync({
    peerUrl: 'http://peer',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      if (!peerUp) throw new TypeError('fetch failed');
      return jsonResponse({ services: [] });
    },
    logger: quietLogger,
  });

  await sync.replicate('deregister', { serviceId: 's1' });
  assert.equal(calls.length, 0);

  peerUp = true;
  await sync.pull();
  await sync.replicate('deregister', { serviceId: 's1' });

  const push = calls.at(-1);
  assert.equal(push.url, 'http://peer/api/sync');
  assert.deepEqual(JSON.parse(push.init.body), { action: 'deregister', payload: { serviceId: 's1' } });
});
