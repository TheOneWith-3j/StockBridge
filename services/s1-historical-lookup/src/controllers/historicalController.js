import { query } from '@stockbridge/db-client';
import { LRUCache } from '../cache/lruCache.js';

const cache = new LRUCache(100, 5 * 60 * 1000);
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TICKER_REGEX = /^[A-Z]{1,10}$/;

function isValidCalendarDate(dateStr) {
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export async function getHistoricalPrices(req, res) {
  const { ticker, startDate, endDate } = req.query;

  if (!ticker || !startDate || !endDate) {
    return res.status(400).json({
      error: 'Missing required query parameters: ticker, startDate, endDate (YYYY-MM-DD)',
    });
  }

  const cleanTicker = String(ticker).trim().toUpperCase();
  if (!TICKER_REGEX.test(cleanTicker)) {
    return res.status(400).json({
      error: 'Invalid ticker symbol format. Must be 1-10 uppercase alphanumeric characters.',
    });
  }

  const cleanStart = String(startDate).trim();
  const cleanEnd = String(endDate).trim();

  if (!isValidCalendarDate(cleanStart) || !isValidCalendarDate(cleanEnd)) {
    return res.status(400).json({
      error: 'Invalid date format. Expected valid YYYY-MM-DD.',
    });
  }

  if (cleanStart > cleanEnd) {
    return res.status(400).json({
      error: 'startDate cannot be after endDate.',
    });
  }

  const cacheKey = `${cleanTicker}:${cleanStart}:${cleanEnd}`;
  const cachedData = cache.get(cacheKey);
  if (cachedData) {
    return res.json({
      ...cachedData,
      cached: true,
      queryDurationMs: 0,
    });
  }

  try {
    const companyResult = await query(
      `SELECT ticker, name, sector, currency FROM companies WHERE ticker = $1`,
      [cleanTicker]
    );

    if (companyResult.rowCount === 0) {
      return res.status(404).json({ error: `Ticker ${cleanTicker} not found` });
    }

    const company = companyResult.rows[0];

    const pricesResult = await query(
      `SELECT trade_date, open_price, high_price, low_price, close_price, volume
       FROM daily_stock_prices
       WHERE ticker = $1 AND trade_date >= $2 AND trade_date <= $3
       ORDER BY trade_date ASC`,
      [cleanTicker, cleanStart, cleanEnd]
    );

    const payload = {
      company,
      requestedRange: { startDate: cleanStart, endDate: cleanEnd },
      count: pricesResult.rowCount,
      queryDurationMs: pricesResult.durationMs,
      cached: false,
      prices: pricesResult.rows,
    };

    cache.set(cacheKey, payload);
    return res.json(payload);
  } catch (err) {
    console.error('[S1 Controller] Failed to process historical lookup:', err.message);
    return res.status(500).json({ error: 'Internal server error processing stock lookup' });
  }
}

export function getHealthStatus(req, res) {
  res.json({
    status: 'healthy',
    serviceId: 's1-historical-lookup',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
