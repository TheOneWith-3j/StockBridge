import { query } from '@stockbridge/db-client';
import { LRUCache } from '../cache/lruCache.js';
import { parseParams, checkRange, rankMovers } from '../lib/topMovers.js';

const cache = new LRUCache(100, 5 * 60 * 1000);
const SERVICE_ID = 's6-top-movers';

const RANGE_SQL = `
  SELECT to_char((SELECT min(trade_date) FROM trading_days), 'YYYY-MM-DD') AS first_day,
         to_char((SELECT max(trade_date) FROM trading_days), 'YYYY-MM-DD') AS last_day,
         to_char((SELECT max(trade_date) FROM trading_days WHERE trade_date <= $1), 'YYYY-MM-DD') AS start_day,
         to_char((SELECT max(trade_date) FROM trading_days WHERE trade_date <= $2), 'YYYY-MM-DD') AS end_day`;

const MOVERS_SQL = `
  SELECT c.ticker, c.name,
         s.close_price AS start_price,
         e.close_price AS end_price,
         round((e.close_price - s.close_price) / s.close_price * 100, 2) AS pct_change
    FROM companies c
    LEFT JOIN daily_stock_prices s ON s.ticker = c.ticker AND s.trade_date = $1
    LEFT JOIN daily_stock_prices e ON e.ticker = c.ticker AND e.trade_date = $2
   ORDER BY c.ticker`;

export async function getTopMovers(req, res) {
  const params = parseParams(req.query);
  if (params.error) {
    return res.status(400).json({ error: params.error });
  }

  const cacheKey = `${params.startDate}:${params.endDate}:${params.limit}`;
  const cachedData = cache.get(cacheKey);
  if (cachedData) {
    return res.json({ ...cachedData, cached: true, queryDurationMs: 0 });
  }

  try {
    const rangeResult = await query(RANGE_SQL, [params.startDate, params.endDate]);
    const row = rangeResult.rows[0];
    const range = {
      firstDay: row.first_day,
      lastDay: row.last_day,
      startDay: row.start_day,
      endDay: row.end_day,
    };

    const rangeError = checkRange(params, range);
    if (rangeError) {
      return res.status(400).json({ error: rangeError });
    }

    const moversResult = await query(MOVERS_SQL, [range.startDay, range.endDay]);
    const movers = rankMovers(moversResult.rows, params.limit);

    const payload = {
      serviceId: SERVICE_ID,
      requestedRange: { startDate: params.startDate, endDate: params.endDate },
      reportedRange: {
        startDate: range.startDay,
        endDate: range.endDay,
        startAdjusted: range.startDay !== params.startDate,
        endAdjusted: range.endDay !== params.endDate,
      },
      limit: params.limit,
      ...movers,
      cached: false,
      queryDurationMs: (rangeResult.durationMs || 0) + (moversResult.durationMs || 0),
    };

    cache.set(cacheKey, payload);
    return res.json(payload);
  } catch (err) {
    console.error('[S6 Controller] Failed to get top movers:', err.message);
    return res.status(500).json({ error: 'Internal server error getting top movers' });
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
