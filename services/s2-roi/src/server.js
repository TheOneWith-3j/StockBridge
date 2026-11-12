import express from 'express';
import { query } from '@stockbridge/db-client';
import { registerService } from '@stockbridge/service-client';

const PORT = parseInt(process.env.PORT || '5002', 10);
const SERVICE_ID = 's2-roi-calculator';
const SERVICE_NAME = 'Stock ROI Calculator';
const SERVICE_DESCRIPTION = 'Calculate percentage return on investment, annualized yield, and net profit over date ranges.';
const SERVICE_TAGS = ['roi', 'returns', 'investment', 'performance'];

const PRIMARY_REGISTRY_URL = process.env.PRIMARY_REGISTRY_URL || 'http://localhost:4001';
const BACKUP_REGISTRY_URL = process.env.BACKUP_REGISTRY_URL || 'http://localhost:4002';
const PUBLIC_SERVICE_URL = process.env.SERVICE_URL || `http://localhost:${PORT}`;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TICKER_REGEX = /^[A-Z]{1,10}$/;

// Performance Tactic: Local In-Memory LRU Cache (100 entries, 5 min TTL)
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;
const roiCache = new Map();

function getCache(key) {
  const item = roiCache.get(key);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    roiCache.delete(key);
    return null;
  }
  return item.data;
}

function setCache(key, data) {
  if (roiCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = roiCache.keys().next().value;
    roiCache.delete(oldestKey);
  }
  roiCache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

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

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    serviceId: SERVICE_ID,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// Core ROI Calculation Endpoint
app.get('/api/roi', async (req, res) => {
  const { ticker, startDate, endDate, investment } = req.query;

  if (!ticker || !startDate || !endDate) {
    return res.status(400).json({
      error: 'Missing required query parameters: ticker, startDate, endDate (YYYY-MM-DD)',
    });
  }

  const cleanTicker = String(ticker).trim().toUpperCase();
  if (!TICKER_REGEX.test(cleanTicker)) {
    return res.status(400).json({ error: 'Invalid ticker symbol format' });
  }

  if (!ISO_DATE_REGEX.test(String(startDate)) || !ISO_DATE_REGEX.test(String(endDate))) {
    return res.status(400).json({ error: 'Invalid date format. Expected YYYY-MM-DD' });
  }

  if (startDate > endDate) {
    return res.status(400).json({ error: 'startDate cannot be after endDate' });
  }

  const initialAmount = investment ? Math.max(1, parseFloat(String(investment)) || 10000) : 10000;

  // Check Local Cache (Performance Tactic)
  const cacheKey = `${cleanTicker}:${startDate}:${endDate}:${initialAmount}`;
  const cachedData = getCache(cacheKey);
  if (cachedData) {
    return res.json({
      ...cachedData,
      cached: true,
      queryDurationMs: 0,
    });
  }

  try {
    // 1. Verify Company exists
    const companyResult = await query(
      `SELECT ticker, name, sector, currency FROM companies WHERE ticker = $1`,
      [cleanTicker]
    );

    if (companyResult.rowCount === 0) {
      return res.status(404).json({ error: `Ticker ${cleanTicker} not found` });
    }

    const company = companyResult.rows[0];

    // 2. Fetch the start price (first trading day on or after startDate)
    const startPriceResult = await query(
      `SELECT trade_date, open_price, close_price 
       FROM daily_stock_prices 
       WHERE ticker = $1 AND trade_date >= $2 AND trade_date <= $3
       ORDER BY trade_date ASC 
       LIMIT 1`,
      [cleanTicker, startDate, endDate]
    );

    // 3. Fetch the end price (last trading day on or before endDate)
    const endPriceResult = await query(
      `SELECT trade_date, open_price, close_price 
       FROM daily_stock_prices 
       WHERE ticker = $1 AND trade_date >= $2 AND trade_date <= $3
       ORDER BY trade_date DESC 
       LIMIT 1`,
      [cleanTicker, startDate, endDate]
    );

    if (startPriceResult.rowCount === 0 || endPriceResult.rowCount === 0) {
      return res.status(404).json({
        error: `Insufficient trading price data for ${cleanTicker} between ${startDate} and ${endDate}`,
      });
    }

    const startRow = startPriceResult.rows[0];
    const endRow = endPriceResult.rows[0];

    const buyPrice = parseFloat(startRow.open_price || startRow.close_price);
    const sellPrice = parseFloat(endRow.close_price);

    const priceDelta = sellPrice - buyPrice;
    const percentageROI = ((priceDelta / buyPrice) * 100);

    const sharesBought = initialAmount / buyPrice;
    const finalValue = sharesBought * sellPrice;
    const netProfit = finalValue - initialAmount;

    // Calculate calendar days & holding period
    const startDay = new Date(startRow.trade_date);
    const endDay = new Date(endRow.trade_date);
    const diffTime = Math.abs(endDay.getTime() - startDay.getTime());
    const daysHeld = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

    // Annualized Return = ((sellPrice / buyPrice) ^ (365 / daysHeld) - 1) * 100
    const annualizedROI = daysHeld > 0 
      ? ((Math.pow(sellPrice / buyPrice, 365 / daysHeld) - 1) * 100) 
      : percentageROI;

    const queryDurationMs = (startPriceResult.durationMs || 0) + (endPriceResult.durationMs || 0);

    const payload = {
      serviceId: SERVICE_ID,
      company,
      investment: {
        initialAmount: Number(initialAmount.toFixed(2)),
        finalValue: Number(finalValue.toFixed(2)),
        netProfit: Number(netProfit.toFixed(2)),
        percentageROI: Number(percentageROI.toFixed(2)),
        annualizedROI: Number(annualizedROI.toFixed(2)),
      },
      priceSummary: {
        buyDate: startRow.trade_date,
        buyPrice: Number(buyPrice.toFixed(4)),
        sellDate: endRow.trade_date,
        sellPrice: Number(sellPrice.toFixed(4)),
        sharesBought: Number(sharesBought.toFixed(4)),
        daysHeld,
      },
      cached: false,
      queryDurationMs,
    };

    setCache(cacheKey, payload);
    return res.json(payload);
  } catch (err) {
    console.error('[S2] Failed to calculate ROI:', err.message);
    return res.status(500).json({ error: 'Internal server error calculating stock ROI' });
  }
});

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
