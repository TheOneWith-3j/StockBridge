import { query } from '@stockbridge/db-client';
import { LRUCache } from '../cache/lruCache.js';
import { parseAlertParams, evaluatePriceAlerts } from '../lib/priceAlert.js';

const cache = new LRUCache(100, 5 * 60 * 1000);
const SERVICE_ID = 's4-price-alert';

export async function checkPriceAlert(req, res) {
  const parsed = parseAlertParams(req.query);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { ticker, startDate, endDate, targetPrice, condition, priceField } = parsed;
  const cacheKey = `${ticker}:${startDate}:${endDate}:${targetPrice}:${condition}:${priceField}`;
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
      [ticker]
    );

    if (companyResult.rowCount === 0) {
      return res.status(404).json({ error: `Ticker ${ticker} not found` });
    }

    const priceResult = await query(
      `SELECT trade_date, open_price, high_price, low_price, close_price
       FROM daily_stock_prices
       WHERE ticker = $1 AND trade_date >= $2 AND trade_date <= $3
       ORDER BY trade_date ASC`,
      [ticker, startDate, endDate]
    );

    if (priceResult.rowCount === 0) {
      return res.status(404).json({
        error: `No trading price data found for ${ticker} between ${startDate} and ${endDate}`,
      });
    }

    const evaluation = evaluatePriceAlerts(priceResult.rows, {
      targetPrice,
      condition,
      priceField,
    });

    const queryDurationMs = (companyResult.durationMs || 0) + (priceResult.durationMs || 0);

    const payload = {
      serviceId: SERVICE_ID,
      company: companyResult.rows[0],
      alertConfig: {
        targetPrice,
        condition,
        priceField,
        startDate,
        endDate,
      },
      ...evaluation,
      cached: false,
      queryDurationMs,
    };

    cache.set(cacheKey, payload);
    return res.json(payload);
  } catch (err) {
    console.error('[S4 Controller] Failed to evaluate price alert:', err.message);
    return res.status(500).json({ error: 'Internal server error evaluating price alert' });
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
