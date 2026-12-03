const HEARTBEAT_INTERVAL_MS = 5_000;
const REQUEST_TIMEOUT_MS = 3_000;

function registryUrlsFromEnv(env) {
  const urls = [
    env.PRIMARY_REGISTRY_URL ?? 'http://localhost:4001',
    env.BACKUP_REGISTRY_URL ?? 'http://localhost:4002',
  ]
    .map((u) => u.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return [...new Set(urls)];
}

// Registers a service with every configured registry and keeps the lease
// alive with a heartbeat to each one. Registries are independent: if one is
// down the others keep the service discoverable, and when it comes back the
// heartbeat gets a 404 and the service registers there again.
export function createServiceClient({
  serviceId,
  name,
  url,
  description = '',
  endpoints = [],
  version = '1.0.0',
  registries = registryUrlsFromEnv(process.env),
  fetchImpl = fetch,
  logger = console,
}) {
  const registration = { serviceId, name, url, description, endpoints, version };
  const reachable = new Map(registries.map((r) => [r, true]));
  let heartbeatTimer = null;
  let stopping = false;

  function post(registry, path, body) {
    return fetchImpl(`${registry}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  }

  function markReachable(registry, ok) {
    if (reachable.get(registry) !== ok) {
      if (ok) logger.log(`[${serviceId}] Registry ${registry} is reachable again`);
      else logger.warn(`[${serviceId}] Registry ${registry} is unreachable`);
    }
    reachable.set(registry, ok);
  }

  async function registerAt(registry) {
    try {
      const res = await post(registry, '/api/register', registration);
      markReachable(registry, true);
      if (res.ok) {
        logger.log(`[${serviceId}] Registered with ${registry}`);
        return true;
      }
      logger.warn(`[${serviceId}] ${registry} rejected registration (HTTP ${res.status})`);
    } catch {
      markReachable(registry, false);
    }
    return false;
  }

  async function heartbeatAt(registry) {
    try {
      const res = await post(registry, `/api/heartbeat/${encodeURIComponent(serviceId)}`, {});
      markReachable(registry, true);
      // 404 means the registry restarted or evicted us, so register again.
      if (res.status === 404 && !stopping) await registerAt(registry);
    } catch {
      markReachable(registry, false);
    }
  }

  async function register() {
    const results = await Promise.all(registries.map(registerAt));
    if (!results.some(Boolean)) {
      logger.error(`[${serviceId}] Could not register with any registry, retrying on the next heartbeat`);
    }
    return results.some(Boolean);
  }

  async function sendHeartbeats() {
    if (stopping) return;
    await Promise.all(registries.map(heartbeatAt));
  }

  async function start() {
    stopping = false;
    await register();
    heartbeatTimer = setInterval(sendHeartbeats, HEARTBEAT_INTERVAL_MS);
    heartbeatTimer.unref?.();
  }

  async function deregister() {
    if (stopping) return;
    stopping = true;
    clearInterval(heartbeatTimer);

    await Promise.allSettled(
      registries.map(async (registry) => {
        const res = await post(registry, '/api/deregister', { serviceId });
        if (res.ok || res.status === 404) {
          logger.log(`[${serviceId}] Deregistered from ${registry}`);
        }
      }),
    );
  }

  return { start, deregister, sendHeartbeats };
}
