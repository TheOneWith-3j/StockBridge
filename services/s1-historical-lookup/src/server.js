import express from 'express';
import { createServiceClient } from '@stockbridge/service-client';
import historicalRoutes from './routes/historicalRoutes.js';

const PORT = parseInt(process.env.PORT || '5001', 10);
const SERVICE_ID = 's1-historical-lookup';
const SERVICE_NAME = 'Historical Stock Lookup';
const SERVICE_DESCRIPTION = 'Query daily OHLCV historical time-series data for S&P 500 equities.';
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

// Mount Routes
app.use(historicalRoutes);

const client = createServiceClient({
  serviceId: SERVICE_ID,
  name: SERVICE_NAME,
  description: SERVICE_DESCRIPTION,
  url: PUBLIC_SERVICE_URL,
  endpoints: [
    { path: '/health', method: 'GET', description: 'Service health check' },
    { path: '/api/historical', method: 'GET', description: 'Historical stock price lookup' },
  ],
  version: '1.0.0',
});

const server = app.listen(PORT, async () => {
  console.log(`[S1] ${SERVICE_NAME} running on port ${PORT}`);
  await client.start();
});

function gracefulShutdown(signal) {
  console.log(`[S1] Received ${signal}. Starting graceful shutdown...`);
  client.deregister().finally(() => {
    server.close(() => {
      console.log('[S1] HTTP server closed');
      process.exit(0);
    });
  });
  setTimeout(() => {
    console.error('[S1] Forced shutdown after timeout');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
