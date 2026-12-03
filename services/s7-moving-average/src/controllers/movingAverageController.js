import { query } from '@stockbridge/db-client';
import { LRUCache } from '../cache/lruCache.js';
import { LONG_WINDOW, buildSeries, classifyTrend, lookbackNotice } from '../lib/movingAverage.js';

const cache = new LRUCache(100, 5 * 60 * 1000);
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TICKER_REGEX = /^[A-Z]{1,10}$/;
const SERVICE_ID = 's7-moving-average';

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

// Prices inside the range plus the LONG_WINDOW - 1 trading days before it,
// which is exactly what the first 50-day average in the range needs.
const PRICES_SQL = `
  SELECT trade_date, close_price
    FROM daily_stock_prices
   WHERE ticker = $1
     AND trade_date <= $3
     AND trade_date >= COALESCE(
           (SELECT min(trade_date) FROM (
              SELECT trade_date
                FROM daily_stock_prices
               WHERE ticker = $1 AND trade_date < $2
               ORDER BY trade_date DESC
               LIMIT ${LONG_WINDOW - 1}
            ) lookback),
           $2::date)
   ORDER BY trade_date ASC`;

export async function getMovingAverages(req, res) {
  const { ticker, startDate, endDate } = req.query;

  if (!ticker || !startDate || !endDate) {
    return res.status(400).json({
      error: 'Missing required query parameters: ticker, startDate, endDate (YYYY-MM-DD)',
    });
  }

  const cleanTicker = String(ticker).trim().toUpperCase();
  if (!TICKER_REGEX.test(cleanTicker)) {
    return res.status(400).json({ error: 'Invalid ticker symbol format' });
  }

  const cleanStart = String(startDate).trim();
  const cleanEnd = String(endDate).trim();
  if (!isValidCalendarDate(cleanStart) || !isValidCalendarDate(cleanEnd)) {
    return res.status(400).json({ error: 'Invalid date format. Expected valid YYYY-MM-DD' });
  }

  if (cleanStart > cleanEnd) {
    return res.status(400).json({ error: 'startDate cannot be after endDate' });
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

    const priceResult = await query(PRICES_SQL, [cleanTicker, cleanStart, cleanEnd]);
    const series = buildSeries(priceResult.rows, cleanStart, cleanEnd);

    if (series.length === 0) {
      return res.status(404).json({
        error: `No trading price data found for ${cleanTicker} between ${cleanStart} and ${cleanEnd}`,
      });
    }

    const latest = series[series.length - 1];
    const trend = classifyTrend(latest.sma20, latest.sma50);
    const queryDurationMs = (companyResult.durationMs || 0) + (priceResult.durationMs || 0);

    const payload = {
      serviceId: SERVICE_ID,
      company: companyResult.rows[0],
      requestedRange: { startDate: cleanStart, endDate: cleanEnd },
      asOfDate: latest.trade_date,
      latestClose: latest.close,
      sma20: latest.sma20,
      sma50: latest.sma50,
      trend,
      tradingDaysInRange: series.length,
      lookbackDaysAvailable: priceResult.rowCount - series.length,
      notice: lookbackNotice(series),
      series,
      cached: false,
      queryDurationMs,
    };

    cache.set(cacheKey, payload);
    return res.json(payload);
  } catch (err) {
    console.error('[S7 Controller] Failed to compute moving averages:', err.message);
    return res.status(500).json({ error: 'Internal server error computing moving averages' });
  }
}

export function getHealthStatus(req, res) {
  res.json({
    status: 'healthy',
    serviceId: SERVICE_ID,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
