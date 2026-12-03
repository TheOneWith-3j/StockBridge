import express from 'express';
import cors from 'cors';
import { createRouter } from './routes.js';
import { createPeerSync } from './peerSync.js';
import * as store from './store.js';

const PORT = Number(process.env.PORT ?? 4001);
const ROLE = process.env.NODE_ROLE ?? (PORT === 4002 ? 'BACKUP' : 'PRIMARY');
const PEER_URL = process.env.PEER_REGISTRY_URL ?? (PORT === 4001 ? 'http://localhost:4002' : 'http://localhost:4001');

const peerSync = createPeerSync({ peerUrl: PEER_URL });

const app = express();
app.use(cors());
app.use(express.json());

const router = createRouter({ role: ROLE, peerSync });
app.use('/api', router);
app.use('/', router);

store.startSweep();

const server = app.listen(PORT, () => {
  console.log(`[registry] ${ROLE} running on port ${PORT} | peer → ${PEER_URL}`);
  peerSync.start();
});

function shutdown() {
  console.log('[registry] Shutting down...');
  store.stopSweep();
  peerSync.stop();
  server.close(() => process.exit(0));
  // Give in-flight requests a moment, then drop open event streams, which
  // would otherwise keep close() waiting.
  setTimeout(() => server.closeAllConnections?.(), 1_000).unref();
  setTimeout(() => process.exit(0), 3_000).unref();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
