import express from 'express';
import cors from 'cors';
import { query } from '@stockbridge/db-client';
import { createServiceClient } from '@stockbridge/service-client';

const PORT = Number(process.env.PORT ?? 5001);
const SERVICE_URL = process.env.SERVICE_URL ?? `http://localhost:${PORT}`;

const app = express();
app.use(cors());
app.use(express.json());

// In-Memory LRU Cache for immutable historical stock data
// SEI Performance Tactic: Maintain Multiple Copies of Data (Bass Ch. 9)
const queryCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CACHE_ENTRIES = 100;

function getCached(key) {
  const item = queryCache.get(key);
  if (!item) return null;
  if (Date.now() - item.cachedAt > CACHE_TTL_MS) {
    queryCache.delete(key);
    return null;
  }
  return item.data;
}

function setCache(key, data) {
  if (queryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = queryCache.keys().next().value;
    queryCache.delete(oldestKey);
  }
  queryCache.set(key, { data, cachedAt: Date.now() });
}

// ISO 8601 YYYY-MM-DD validator
function isValidDateString(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const d = new Date(str);
  return !isNaN(d.getTime()) && d.toISOString().startsWith(str);
}

// Health check endpoint
app.get('/health', (_req, res) => {
  res.json({ status: 'up', service: 'S1-Historical-Stock-Lookup', port: PORT });
});

// Primary endpoint: GET /api/historical
app.get('/api/historical', async (req, res) => {
  try {
    const { ticker, startDate, endDate } = req.query;

    // Validate ticker
    if (!ticker || typeof ticker !== 'string' || !ticker.trim()) {
      return res.status(400).json({
        error: 'Missing required query parameter: ticker (e.g. ?ticker=AAPL)',
      });
    }

    // Validate dates
    if (!startDate || !endDate) {
      return res.status(400).json({
        error: 'Both startDate and endDate are required in YYYY-MM-DD format',
      });
    }

    if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
      return res.status(400).json({
        error: 'Invalid date format. Expected YYYY-MM-DD with valid calendar dates',
      });
    }

    if (startDate > endDate) {
      return res.status(400).json({
        error: `startDate (${startDate}) cannot be after endDate (${endDate})`,
      });
    }

    const cleanTicker = ticker.trim().toUpperCase();
    const cacheKey = `${cleanTicker}:${startDate}:${endDate}`;

    const cachedData = getCached(cacheKey);
    if (cachedData) {
      return res.json({
        ...cachedData,
        cached: true,
        queryDurationMs: 0,
      });
    }

    // Check if company exists in master table
    const companyResult = await query(
      'SELECT ticker, name, sector, currency FROM companies WHERE ticker = $1',
      [cleanTicker]
    );

    if (companyResult.rowCount === 0) {
      return res.status(404).json({
        error: `Company with ticker '${cleanTicker}' is not tracked in the platform`,
      });
    }

    const company = companyResult.rows[0];

    // Query daily prices chronologically
    const pricesResult = await query(
      `SELECT 
        TO_CHAR(trade_date, 'YYYY-MM-DD') AS trade_date,
        open_price,
        high_price,
        low_price,
        close_price,
        volume
      FROM daily_stock_prices
      WHERE ticker = $1 AND trade_date >= $2 AND trade_date <= $3
      ORDER BY trade_date ASC`,
      [cleanTicker, startDate, endDate]
    );

    const payload = {
      company,
      requestedRange: { startDate, endDate },
      count: pricesResult.rowCount,
      queryDurationMs: pricesResult.durationMs,
      cached: false,
      prices: pricesResult.rows,
    };

    setCache(cacheKey, payload);
    return res.json(payload);
  } catch (err) {
    console.error('[S1] Failed to process historical price lookup:', err.message);
    return res.status(500).json({ error: 'Internal server error processing stock lookup' });
  }
});

const server = app.listen(PORT, async () => {
  console.log(`[S1] Historical Stock Lookup running on port ${PORT}`);

  const registryClient = createServiceClient({
    serviceId: 'S1',
    name: 'Historical Stock Lookup',
    url: SERVICE_URL,
    description: 'Retrieves historical daily OHLCV prices for a specified company and date range.',
    endpoints: [
      {
        path: '/api/historical',
        method: 'GET',
        params: ['ticker', 'startDate', 'endDate'],
      },
    ],
    version: '1.0.0',
  });

  await registryClient.start();
});

function shutdown() {
  console.log('[S1] Shutting down service...');
  server.close(() => process.exit(0));
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
