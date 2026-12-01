import express from 'express';
import { createServiceClient } from '@stockbridge/service-client';
import compareRoutes from './routes/compareRoutes.js';

const PORT = parseInt(process.env.PORT || '5003', 10);
const SERVICE_ID = 's3-company-comparison';
const SERVICE_NAME = 'Company Comparison';
const SERVICE_DESCRIPTION =
  'Compare historical stock performance, returns, and price ranges across multiple companies over a common date range.';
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

app.use(compareRoutes);

const client = createServiceClient({
  serviceId: SERVICE_ID,
  name: SERVICE_NAME,
  description: SERVICE_DESCRIPTION,
  url: PUBLIC_SERVICE_URL,
  endpoints: [
    { path: '/health', method: 'GET', description: 'Service health check' },
    { path: '/api/compare', method: 'GET', description: 'Compare multiple companies over a date range' },
  ],
  version: '1.0.0',
});

const server = app.listen(PORT, async () => {
  console.log(`[S3] ${SERVICE_NAME} running on port ${PORT}`);
  await client.start();
});

function gracefulShutdown(signal) {
  console.log(`[S3] Received ${signal}. Starting graceful shutdown...`);
  client.deregister().finally(() => {
    server.close(() => {
      console.log('[S3] HTTP server closed');
      process.exit(0);
    });
  });
  setTimeout(() => {
    console.error('[S3] Forced shutdown after timeout');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
