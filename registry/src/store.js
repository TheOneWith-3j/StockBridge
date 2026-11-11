// In-memory service catalog with heartbeat TTL eviction.
// SEI Availability Tactics: Heartbeat, Removal from Service (Bass Ch. 4)

const TTL_MS = 15_000;        // mark UNHEALTHY after 15s of silence
const EVICT_AFTER_MS = 30_000; // fully remove after 30s (2x TTL)
const SWEEP_INTERVAL_MS = 3_000;

const services = new Map();
let sweepTimer = null;

export function register(data) {
  const { serviceId, name, url } = data;

  if (!serviceId || !name || !url) {
    throw new Error('serviceId, name, and url are required');
  }

  const existing = services.get(serviceId);
  const now = Date.now();

  services.set(serviceId, {
    ...data,
    status: 'healthy',
    registeredAt: existing?.registeredAt ?? new Date(now).toISOString(),
    lastHeartbeat: now,
  });

  return services.get(serviceId);
}

export function heartbeat(serviceId) {
  const entry = services.get(serviceId);
  if (!entry) return null;

  entry.status = 'healthy';
  entry.lastHeartbeat = Date.now();
  return entry;
}

export function deregister(serviceId) {
  return services.delete(serviceId);
}

export function find(serviceId) {
  return services.get(serviceId) ?? null;
}

export function list({ includeUnhealthy = false } = {}) {
  const all = [...services.values()];
  return includeUnhealthy ? all : all.filter(s => s.status === 'healthy');
}

export function search(term) {
  if (!term?.trim()) return list();
  const lower = term.toLowerCase();
  return list().filter(s =>
    s.serviceId.toLowerCase().includes(lower) ||
    s.name.toLowerCase().includes(lower) ||
    s.description?.toLowerCase().includes(lower)
  );
}

export function applySnapshot(entries) {
  const now = Date.now();
  const incomingIds = new Set(entries.map(e => e.serviceId));

  // Remove any stale services not present in peer snapshot
  for (const id of services.keys()) {
    if (!incomingIds.has(id)) {
      services.delete(id);
    }
  }

  // Upsert incoming entries with refreshed heartbeat
  for (const entry of entries) {
    services.set(entry.serviceId, { ...entry, lastHeartbeat: now });
  }
}

export function snapshot() {
  return [...services.values()];
}

export function startSweep() {
  sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, entry] of services.entries()) {
      const silent = now - entry.lastHeartbeat;
      if (silent > EVICT_AFTER_MS) {
        console.log(`[registry] Evicting ${id} — silent for ${Math.round(silent / 1000)}s`);
        services.delete(id);
      } else if (silent > TTL_MS && entry.status === 'healthy') {
        console.warn(`[registry] Marking ${id} unhealthy — no heartbeat for ${Math.round(silent / 1000)}s`);
        entry.status = 'unhealthy';
      }
    }
  }, SWEEP_INTERVAL_MS);

  sweepTimer.unref?.();
}

export function stopSweep() {
  clearInterval(sweepTimer);
}
