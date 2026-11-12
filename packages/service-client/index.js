const HEARTBEAT_INTERVAL_MS = 5_000;
const REQUEST_TIMEOUT_MS = 3_000;

export function createServiceClient({
  serviceId,
  name,
  url,
  description = '',
  endpoints = [],
  version = '1.0.0',
}) {
  const registries = [
    process.env.PRIMARY_REGISTRY_URL ?? 'http://localhost:4001',
    process.env.BACKUP_REGISTRY_URL ?? 'http://localhost:4002',
  ];

  let activeIndex = 0;
  let heartbeatTimer = null;

  function activeRegistry() {
    return registries[activeIndex];
  }

  function switchRegistry() {
    const next = (activeIndex + 1) % registries.length;
    console.warn(`[${serviceId}] Registry ${registries[activeIndex]} unreachable — switching to ${registries[next]}`);
    activeIndex = next;
  }

  async function post(path, body, index = activeIndex) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(`${registries[index]}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      return res;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function registerAt(index) {
    try {
      const res = await post('/api/register', {
        serviceId, name, url, description, endpoints, version,
      }, index);
      if (res.ok) {
        console.log(`[${serviceId}] Registered with registry at ${registries[index]}`);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async function register() {
    const results = await Promise.all(registries.map((_registry, index) => registerAt(index)));
    if (!results.some(Boolean)) {
      console.error(`[${serviceId}] Could not register with any registry — will retry on next heartbeat`);
    }
  }

  async function sendHeartbeat() {
    try {
      const res = await post(`/api/heartbeat/${serviceId}`, {});
      if (res.status === 404) {
        // Registry restarted and lost our record — re-register immediately
        await register();
      } else if (!res.ok) {
        switchRegistry();
      }
    } catch {
      switchRegistry();
      await register();
    }

    await register();
  }

  async function deregister() {
    clearInterval(heartbeatTimer);
    try {
      await post('/api/deregister', { serviceId });
      console.log(`[${serviceId}] Deregistered cleanly`);
    } catch {
      // Best-effort — registry TTL will clean up the record on its own
    }
  }

  async function start() {
    await register();

    heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
    heartbeatTimer.unref?.();

    process.once('SIGINT', deregister);
    process.once('SIGTERM', deregister);
  }

  return { start, deregister };
}
