import express from 'express';
import { createServiceClient } from '@stockbridge/service-client';
import priceAlertRoutes from './routes/priceAlertRoutes.js';

const PORT = parseInt(process.env.PORT || '5004', 10);
const SERVICE_ID = 's4-price-alert';
const SERVICE_NAME = 'Stock Price Alert';
const SERVICE_DESCRIPTION =
  'Evaluate when a stock reached a target price (above or below) across a historical date range.';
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

app.use(priceAlertRoutes);

const client = createServiceClient({
  serviceId: SERVICE_ID,
  name: SERVICE_NAME,
  description: SERVICE_DESCRIPTION,
  url: PUBLIC_SERVICE_URL,
  endpoints: [
    { path: '/health', method: 'GET', description: 'Service health check' },
    { path: '/api/price-alert', method: 'GET', description: 'Check historical target price hits' },
  ],
  version: '1.0.0',
});

const server = app.listen(PORT, async () => {
  console.log(`[S4] ${SERVICE_NAME} running on port ${PORT}`);
  await client.start();
});

function gracefulShutdown(signal) {
  console.log(`[S4] Received ${signal}. Starting graceful shutdown...`);
  client.deregister().finally(() => {
    server.close(() => {
      console.log('[S4] HTTP server closed');
      process.exit(0);
    });
  });
  setTimeout(() => {
    console.error('[S4] Forced shutdown after timeout');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
