import * as store from './store.js';

const SYNC_INTERVAL_MS = 4_000;
const PEER_TIMEOUT_MS = 2_000;

// Keeps the two registries in step. Changes are pushed to the peer as they
// happen, and each side also pulls the peer's full catalog every few seconds
// to repair anything a lost push missed. The first pull runs at startup, so a
// registry that restarts gets its catalog back from the peer straight away.
export function createPeerSync({ peerUrl, fetchImpl = fetch, logger = console }) {
  let peerAlive = false;
  let timer = null;
  let stopped = false;

  function markPeer(alive) {
    if (alive !== peerAlive) {
      if (alive) logger.log(`[registry] Peer ${peerUrl} is reachable`);
      else logger.warn(`[registry] Peer ${peerUrl} is unreachable`);
    }
    peerAlive = alive;
  }

  async function replicate(action, payload) {
    if (!peerAlive) return;
    try {
      await fetchImpl(`${peerUrl}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload }),
        signal: AbortSignal.timeout(PEER_TIMEOUT_MS),
      });
    } catch {
      // The next pull repairs a lost push.
    }
  }

  async function pull() {
    try {
      const res = await fetchImpl(`${peerUrl}/api/services?includeUnhealthy=true`, {
        signal: AbortSignal.timeout(PEER_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      markPeer(true);
      return store.mergeSnapshot(body?.services);
    } catch {
      markPeer(false);
      return [];
    }
  }

  async function start() {
    stopped = false;
    const tick = async () => {
      await pull();
      if (stopped) return;
      timer = setTimeout(tick, SYNC_INTERVAL_MS);
      timer.unref?.();
    };
    await tick();
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
  }

  return {
    replicate,
    pull,
    start,
    stop,
    isPeerAlive: () => peerAlive,
  };
}
