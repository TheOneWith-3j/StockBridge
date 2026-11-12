import express from 'express';
import cors from 'cors';
import { createRouter } from './routes.js';
import * as store from './store.js';

const PORT = Number(process.env.PORT ?? 4001);
const ROLE = process.env.NODE_ROLE ?? (PORT === 4002 ? 'BACKUP' : 'PRIMARY');
const PEER_URL = process.env.PEER_REGISTRY_URL ?? (PORT === 4001 ? 'http://localhost:4002' : 'http://localhost:4001');

// Peer sync — pushes state changes to the other registry instance
const peerSync = {
  peerAlive: false,

  async replicate(action, payload) {
    if (!this.peerAlive) return;
    try {
      await fetch(`${PEER_URL}/api/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload }),
        signal: AbortSignal.timeout(2_000),
      });
    } catch {
      // Non-critical — peer will reconcile on next pull
    }
  },

  startHealthLoop() {
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${PEER_URL}/api/health`, {
          signal: AbortSignal.timeout(2_000),
        });
        const wasAlive = this.peerAlive;
        this.peerAlive = res.ok;

        // Periodic state synchronization: Backup reconciles with Primary's active snapshot
        if (this.peerAlive && ROLE === 'BACKUP') {
          const data = await fetch(`${PEER_URL}/api/services?includeUnhealthy=true`).then(r => r.json());
          if (data?.services) store.applySnapshot(data.services);
        }
      } catch {
        this.peerAlive = false;
      }
    }, 4_000);

    interval.unref?.();
  },
};

const app = express();
app.use(cors());
app.use(express.json());

const router = createRouter({ role: ROLE, peerSync });
app.use('/api', router);
app.use('/', router);

store.startSweep();
peerSync.startHealthLoop();

const server = app.listen(PORT, () => {
  console.log(`[registry] ${ROLE} running on port ${PORT} | peer → ${PEER_URL}`);
});

function shutdown() {
  console.log('[registry] Shutting down...');
  store.stopSweep();
  server.close(() => process.exit(0));
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
