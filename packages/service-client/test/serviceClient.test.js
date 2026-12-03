import test from 'node:test';
import assert from 'node:assert/strict';
import { createServiceClient } from '../index.js';

const quietLogger = { log() {}, warn() {}, error() {} };
const PRIMARY = 'http://primary';
const BACKUP = 'http://backup';

// Fake registry network: `handlers[registry]` decides each response.
function createNetwork(handlers) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const { origin, pathname } = new URL(url);
    calls.push({ registry: origin, path: pathname, body: JSON.parse(init.body) });
    const status = handlers[origin](pathname);
    if (status === 'down') throw new TypeError('fetch failed');
    return new Response('{}', { status });
  };
  return { calls, fetchImpl };
}

function makeClient(fetchImpl) {
  return createServiceClient({
    serviceId: 's1-historical-lookup',
    name: 'Historical Stock Lookup',
    url: 'http://localhost:5001',
    registries: [PRIMARY, BACKUP],
    fetchImpl,
    logger: quietLogger,
  });
}

test('start: registers with every registry', async () => {
  const { calls, fetchImpl } = createNetwork({ [PRIMARY]: () => 201, [BACKUP]: () => 201 });
  const client = makeClient(fetchImpl);

  await client.start();
  await client.deregister();

  const registrations = calls.filter((c) => c.path === '/api/register');
  assert.deepEqual(registrations.map((c) => c.registry).sort(), [BACKUP, PRIMARY]);
  assert.equal(registrations[0].body.url, 'http://localhost:5001');
});

test('heartbeat: re-registers only with the registry that lost the record', async () => {
  const { calls, fetchImpl } = createNetwork({
    [PRIMARY]: (path) => (path.startsWith('/api/heartbeat') ? 404 : 201),
    [BACKUP]: () => 200,
  });
  const client = makeClient(fetchImpl);

  await client.sendHeartbeats();

  const reRegistrations = calls.filter((c) => c.path === '/api/register');
  assert.deepEqual(reRegistrations.map((c) => c.registry), [PRIMARY]);
});

test('heartbeat: a registry that is down does not stop heartbeats to the other', async () => {
  const { calls, fetchImpl } = createNetwork({ [PRIMARY]: () => 'down', [BACKUP]: () => 200 });
  const client = makeClient(fetchImpl);

  await client.sendHeartbeats();

  assert.ok(calls.some((c) => c.registry === BACKUP && c.path === '/api/heartbeat/s1-historical-lookup'));
});

test('deregister: removes the service from every registry, even if one is down', async () => {
  const { calls, fetchImpl } = createNetwork({ [PRIMARY]: () => 'down', [BACKUP]: () => 200 });
  const client = makeClient(fetchImpl);

  await client.deregister();

  const deregistrations = calls.filter((c) => c.path === '/api/deregister');
  assert.deepEqual(deregistrations.map((c) => c.registry).sort(), [BACKUP, PRIMARY]);
});

test('deregister: no heartbeat or re-registration happens afterwards', async () => {
  const { calls, fetchImpl } = createNetwork({ [PRIMARY]: () => 404, [BACKUP]: () => 404 });
  const client = makeClient(fetchImpl);

  await client.deregister();
  const before = calls.length;
  await client.sendHeartbeats();
  await client.deregister();

  assert.equal(calls.length, before);
});
