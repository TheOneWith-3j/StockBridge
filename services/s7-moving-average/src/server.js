import express from 'express';
import { createServiceClient } from '@stockbridge/service-client';
import movingAverageRoutes from './routes/movingAverageRoutes.js';

const PORT = parseInt(process.env.PORT || '5007', 10);
const SERVICE_ID = 's7-moving-average';
const SERVICE_NAME = 'Moving Average';
const SERVICE_DESCRIPTION =
  'Compute 20-day and 50-day simple moving averages (SMA) with bullish/bearish trend classification.';
const PUBLIC_SERVICE_URL = process.env.SERVICE_URL || `http://localhost:${PORT}`;

const app = express();
app.use(express.json());

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

app.use(movingAverageRoutes);

const client = createServiceClient({
  serviceId: SERVICE_ID,
  name: SERVICE_NAME,
  description: SERVICE_DESCRIPTION,
  url: PUBLIC_SERVICE_URL,
  endpoints: [
    { path: '/health', method: 'GET', description: 'Service health check' },
    { path: '/api/moving-average', method: 'GET', description: '20-day and 50-day moving averages with trend label' },
  ],
  version: '1.0.0',
});

const server = app.listen(PORT, async () => {
  console.log(`[S7] ${SERVICE_NAME} running on port ${PORT}`);
  await client.start();
});

function gracefulShutdown(signal) {
  console.log(`[S7] Received ${signal}. Starting graceful shutdown...`);
  client.deregister().finally(() => {
    server.close(() => {
      console.log('[S7] HTTP server closed');
      process.exit(0);
    });
  });
  setTimeout(() => {
    console.error('[S7] Forced shutdown after timeout');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
