import express from 'express';
import { registerService } from '@stockbridge/service-client';
import roiRoutes from './routes/roiRoutes.js';

const PORT = parseInt(process.env.PORT || '5002', 10);
const SERVICE_ID = 's2-roi-calculator';
const SERVICE_NAME = 'Stock ROI Calculator';
const SERVICE_DESCRIPTION = 'Calculate percentage return on investment, annualized yield, and net profit over date ranges.';
const SERVICE_TAGS = ['roi', 'returns', 'investment', 'performance'];

const PRIMARY_REGISTRY_URL = process.env.PRIMARY_REGISTRY_URL || 'http://localhost:4001';
const BACKUP_REGISTRY_URL = process.env.BACKUP_REGISTRY_URL || 'http://localhost:4002';
const PUBLIC_SERVICE_URL = process.env.SERVICE_URL || `http://localhost:${PORT}`;

const app = express();
app.use(express.json());

// CORS headers for direct browser invocation
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Mount modular routes
app.use(roiRoutes);

let registryHandle = null;

const server = app.listen(PORT, async () => {
  console.log(`[S2] ${SERVICE_NAME} running on port ${PORT}`);

  try {
    registryHandle = await registerService({
      serviceId: SERVICE_ID,
      name: SERVICE_NAME,
      description: SERVICE_DESCRIPTION,
      url: PUBLIC_SERVICE_URL,
      tags: SERVICE_TAGS,
      version: '1.0.0',
      registryUrls: [PRIMARY_REGISTRY_URL, BACKUP_REGISTRY_URL],
      heartbeatIntervalMs: 5000,
    });
    console.log('[S2] Successfully registered with service registry');
  } catch (err) {
    console.error('[S2] Initial registry registration failed:', err.message);
  }
});

function gracefulShutdown(signal) {
  console.log(`[S2] Received ${signal}. Starting graceful shutdown...`);
  if (registryHandle && typeof registryHandle.stop === 'function') {
    registryHandle.stop();
  }
  server.close(() => {
    console.log('[S2] HTTP server closed');
    process.exit(0);
  });
  setTimeout(() => {
    console.error('[S2] Forced shutdown after timeout');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
