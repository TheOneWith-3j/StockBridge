import express from 'express';
import { createServiceClient } from '@stockbridge/service-client';
import portfolioRoutes from './routes/portfolioRoutes.js';

const PORT = parseInt(process.env.PORT || '5005', 10);
const SERVICE_ID = 's5-portfolio-performance';
const SERVICE_NAME = 'Portfolio Performance';
const SERVICE_DESCRIPTION =
  'Calculate weighted historical returns, profit, and annualized yield across a multi-stock portfolio.';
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

app.use(portfolioRoutes);

const client = createServiceClient({
  serviceId: SERVICE_ID,
  name: SERVICE_NAME,
  description: SERVICE_DESCRIPTION,
  url: PUBLIC_SERVICE_URL,
  endpoints: [
    { path: '/health', method: 'GET', description: 'Service health check' },
    { path: '/api/portfolio', method: 'GET', description: 'Weighted portfolio historical return' },
  ],
  version: '1.0.0',
});

const server = app.listen(PORT, async () => {
  console.log(`[S5] ${SERVICE_NAME} running on port ${PORT}`);
  await client.start();
});

function gracefulShutdown(signal) {
  console.log(`[S5] Received ${signal}. Starting graceful shutdown...`);
  client.deregister().finally(() => {
    server.close(() => {
      console.log('[S5] HTTP server closed');
      process.exit(0);
    });
  });
  setTimeout(() => {
    console.error('[S5] Forced shutdown after timeout');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
