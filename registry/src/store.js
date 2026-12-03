// In-memory service catalog with heartbeat-based expiry.
//
// A record goes unhealthy after TTL_MS without a heartbeat and is evicted
// after EVICT_AFTER_MS. Deregistered ids are remembered for TOMBSTONE_MS so
// a stale copy pulled from the peer registry cannot bring them back.
//
// Every change a client cares about is published through events.js.

import { publish, EventType } from './events.js';

export const TTL_MS = 15_000;
export const EVICT_AFTER_MS = 30_000;
const SWEEP_INTERVAL_MS = 3_000;
const TOMBSTONE_MS = 60_000;

const services = new Map();
const tombstones = new Map();
let sweepTimer = null;

function statusFor(lastHeartbeat, now) {
  return now - lastHeartbeat > TTL_MS ? 'unhealthy' : 'healthy';
}

function sameListing(a, b) {
  return a.url === b.url && a.name === b.name && a.description === b.description && a.version === b.version;
}

function publishChange(previous, current) {
  if (!previous || !sameListing(previous, current)) {
    publish(EventType.REGISTERED, current.serviceId, current);
  } else if (previous.status !== current.status) {
    const type = current.status === 'healthy' ? EventType.HEALTHY : EventType.UNHEALTHY;
    publish(type, current.serviceId, current);
  }
}

export function register(data, now = Date.now()) {
  const { serviceId, name, url } = data ?? {};

  if (!serviceId || !name || !url) {
    throw new Error('serviceId, name, and url are required');
  }

  const existing = services.get(serviceId);
  const record = {
    ...data,
    status: 'healthy',
    registeredAt: existing?.registeredAt ?? new Date(now).toISOString(),
    lastHeartbeat: now,
  };

  tombstones.delete(serviceId);
  services.set(serviceId, record);
  publishChange(existing && { ...existing }, record);
  return record;
}

export function heartbeat(serviceId, now = Date.now()) {
  const entry = services.get(serviceId);
  if (!entry) return null;

  const wasUnhealthy = entry.status !== 'healthy';
  entry.status = 'healthy';
  entry.lastHeartbeat = now;
  if (wasUnhealthy) publish(EventType.HEALTHY, serviceId, entry);
  return entry;
}

export function deregister(serviceId, now = Date.now()) {
  tombstones.set(serviceId, now);
  const removed = services.delete(serviceId);
  if (removed) publish(EventType.DEREGISTERED, serviceId);
  return removed;
}

export function find(serviceId) {
  return services.get(serviceId) ?? null;
}

export function list({ includeUnhealthy = false } = {}) {
  const all = [...services.values()];
  return includeUnhealthy ? all : all.filter((s) => s.status === 'healthy');
}

// Every whitespace-separated term must appear in the id, name or description.
export function search(term) {
  const terms = String(term ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return list();

  return list().filter((s) => {
    const text = `${s.serviceId} ${s.name} ${s.description ?? ''}`.toLowerCase();
    return terms.every((t) => text.includes(t));
  });
}

// Merge a catalog copy received from the peer registry. The newest heartbeat
// wins; nothing is deleted here, so a peer that restarted with an empty
// catalog cannot wipe this one. Returns the ids that changed.
export function mergeSnapshot(entries, now = Date.now()) {
  const changed = [];
  if (!Array.isArray(entries)) return changed;

  for (const entry of entries) {
    if (!entry?.serviceId || !entry.name || !entry.url) continue;

    const heartbeatAt = Number(entry.lastHeartbeat);
    if (!Number.isFinite(heartbeatAt) || now - heartbeatAt > EVICT_AFTER_MS) continue;

    const removedAt = tombstones.get(entry.serviceId);
    if (removedAt !== undefined && heartbeatAt <= removedAt) continue;

    const local = services.get(entry.serviceId);
    if (local && local.lastHeartbeat >= heartbeatAt) continue;

    const merged = {
      ...entry,
      registeredAt: local?.registeredAt ?? entry.registeredAt,
      lastHeartbeat: heartbeatAt,
      status: statusFor(heartbeatAt, now),
    };
    services.set(entry.serviceId, merged);
    publishChange(local && { ...local }, merged);
    changed.push(entry.serviceId);
  }

  return changed;
}

export function snapshot() {
  return [...services.values()];
}

export function sweep(now = Date.now()) {
  for (const [id, entry] of services.entries()) {
    const silent = now - entry.lastHeartbeat;
    if (silent > EVICT_AFTER_MS) {
      console.log(`[registry] Evicting ${id}, silent for ${Math.round(silent / 1000)}s`);
      services.delete(id);
      publish(EventType.EVICTED, id);
    } else if (silent > TTL_MS && entry.status === 'healthy') {
      console.warn(`[registry] Marking ${id} unhealthy, no heartbeat for ${Math.round(silent / 1000)}s`);
      entry.status = 'unhealthy';
      publish(EventType.UNHEALTHY, id, entry);
    }
  }

  for (const [id, removedAt] of tombstones.entries()) {
    if (now - removedAt > TOMBSTONE_MS) tombstones.delete(id);
  }
}

export function startSweep() {
  sweepTimer = setInterval(() => sweep(), SWEEP_INTERVAL_MS);
  sweepTimer.unref?.();
}

export function stopSweep() {
  clearInterval(sweepTimer);
}

export function clear() {
  services.clear();
  tombstones.clear();
}
