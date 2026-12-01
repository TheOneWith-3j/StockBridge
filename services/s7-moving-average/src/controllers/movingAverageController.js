import { query } from '@stockbridge/db-client';
import { LRUCache } from '../cache/lruCache.js';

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

function computeSMA(values, windowSize, endIndex) {
  if (endIndex + 1 < windowSize) return null;
  let sum = 0;
  for (let i = endIndex - windowSize + 1; i <= endIndex; i++) {
    sum += values[i];
  }
  return Number((sum / windowSize).toFixed(4));
}

function determineTrend(latestClose, sma20, sma50) {
  if (sma20 !== null && sma50 !== null) {
    if (latestClose > sma20 && sma20 > sma50) return 'Bullish (Uptrend)';
    if (latestClose < sma20 && sma20 < sma50) return 'Bearish (Downtrend)';
    if (sma20 > sma50 * 1.005) return 'Moderately Bullish';
    if (sma20 < sma50 * 0.995) return 'Moderately Bearish';
    return 'Neutral (Consolidation)';
  }
  if (sma20 !== null) {
    if (latestClose > sma20 * 1.005) return 'Bullish (Short-Term)';
    if (latestClose < sma20 * 0.995) return 'Bearish (Short-Term)';
    return 'Neutral (Short-Term)';
  }
  return 'Insufficient Data (< 20 trading days)';
}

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

    // Fetch up to 250 trading days up to endDate so 20-day and 50-day SMAs
    // have full lookback history even for short display windows.
    const priceResult = await query(
      `SELECT trade_date, close_price
       FROM (
         SELECT trade_date, close_price
         FROM daily_stock_prices
         WHERE ticker = $1 AND trade_date <= $2
         ORDER BY trade_date DESC
         LIMIT 250
       ) sub
       ORDER BY trade_date ASC`,
      [cleanTicker, cleanEnd]
    );

    const allRows = priceResult.rows;
    if (allRows.length === 0) {
      return res.status(404).json({
        error: `No trading price data found for ${cleanTicker} on or before ${cleanEnd}`,
      });
    }

    const closes = allRows.map((r) => parseFloat(r.close_price));
    const series = [];

    for (let i = 0; i < allRows.length; i++) {
      const rawDate = allRows[i].trade_date;
      const dateStr = rawDate instanceof Date
        ? rawDate.toISOString().slice(0, 10)
        : String(rawDate).slice(0, 10);

      if (dateStr >= cleanStart && dateStr <= cleanEnd) {
        series.push({
          trade_date: dateStr,
          close: Number(closes[i].toFixed(4)),
          sma20: computeSMA(closes, 20, i),
          sma50: computeSMA(closes, 50, i),
        });
      }
    }

    if (series.length === 0) {
      return res.status(404).json({
        error: `No trading price data found for ${cleanTicker} between ${cleanStart} and ${cleanEnd}`,
      });
    }

    const latest = series[series.length - 1];
    const trend = determineTrend(latest.close, latest.sma20, latest.sma50);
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
      lookbackDaysAvailable: allRows.length,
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
