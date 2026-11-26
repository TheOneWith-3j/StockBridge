import express from 'express';
import { createServiceClient } from '@stockbridge/service-client';
import topMoversRoutes from './routes/topMoversRoutes.js';

const PORT = parseInt(process.env.PORT || '5006', 10);
const SERVICE_ID = 's6-top-movers';
const SERVICE_NAME = 'Top Movers Search';
const SERVICE_DESCRIPTION = 'Find the biggest gainers and losers across all tracked stocks between two dates.';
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

app.use(topMoversRoutes);

const client = createServiceClient({
  serviceId: SERVICE_ID,
  name: SERVICE_NAME,
  description: SERVICE_DESCRIPTION,
  url: PUBLIC_SERVICE_URL,
  endpoints: [
    { path: '/health', method: 'GET', description: 'Service health check' },
    { path: '/api/top-movers', method: 'GET', description: 'Top gainers and losers between two dates' },
  ],
  version: '1.0.0',
});

const server = app.listen(PORT, async () => {
  console.log(`[S6] ${SERVICE_NAME} running on port ${PORT}`);
  await client.start();
});

function gracefulShutdown(signal) {
  console.log(`[S6] Received ${signal}. Starting graceful shutdown...`);
  client.deregister().finally(() => {
    server.close(() => {
      console.log('[S6] HTTP server closed');
      process.exit(0);
    });
  });
  setTimeout(() => {
    console.error('[S6] Forced shutdown after timeout');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
