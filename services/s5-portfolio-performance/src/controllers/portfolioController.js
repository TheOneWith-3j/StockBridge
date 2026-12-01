import { query } from '@stockbridge/db-client';
import { LRUCache } from '../cache/lruCache.js';
import { parsePortfolioParams, computePortfolioPerformance } from '../lib/portfolio.js';

const cache = new LRUCache(100, 5 * 60 * 1000);
const SERVICE_ID = 's5-portfolio-performance';

export async function calculatePortfolio(req, res) {
  const parsed = parsePortfolioParams(req.query);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { holdings, startDate, endDate, investment } = parsed;
  const normalizedKey = [...holdings]
    .sort((a, b) => a.ticker.localeCompare(b.ticker))
    .map((h) => `${h.ticker}:${h.weight}`)
    .join(',');
  const cacheKey = `${normalizedKey}|${startDate}|${endDate}|${investment}`;

  const cachedData = cache.get(cacheKey);
  if (cachedData) {
    return res.json({
      ...cachedData,
      cached: true,
      queryDurationMs: 0,
    });
  }

  try {
    const tickers = holdings.map((h) => h.ticker);

    const companiesResult = await query(
      `SELECT ticker, name, sector, currency
       FROM companies
       WHERE ticker = ANY($1::text[])`,
      [tickers]
    );

    const companyMap = new Map(companiesResult.rows.map((c) => [c.ticker, c]));

    const pricesResult = await query(
      `SELECT ticker, trade_date, open_price, close_price
       FROM daily_stock_prices
       WHERE ticker = ANY($1::text[])
         AND trade_date >= $2
         AND trade_date <= $3
       ORDER BY ticker ASC, trade_date ASC`,
      [tickers, startDate, endDate]
    );

    const rowsByTicker = new Map();
    for (const row of pricesResult.rows) {
      if (!rowsByTicker.has(row.ticker)) {
        rowsByTicker.set(row.ticker, []);
      }
      rowsByTicker.get(row.ticker).push(row);
    }

    const validHoldings = [];
    const excluded = [];

    for (const h of holdings) {
      const company = companyMap.get(h.ticker);
      const rows = rowsByTicker.get(h.ticker);
      if (!company) {
        excluded.push({ ticker: h.ticker, reason: 'Ticker not found' });
        continue;
      }
      if (!rows || rows.length === 0) {
        excluded.push({ ticker: h.ticker, reason: 'No price data in selected date range' });
        continue;
      }
      validHoldings.push({ ...h, company, rows });
    }

    if (validHoldings.length === 0) {
      return res.status(404).json({
        error: 'None of the specified holdings have valid price data in the selected range',
        excluded,
      });
    }

    const result = computePortfolioPerformance(validHoldings, investment);
    const queryDurationMs = (companiesResult.durationMs || 0) + (pricesResult.durationMs || 0);

    const payload = {
      serviceId: SERVICE_ID,
      requestedRange: { startDate, endDate },
      ...result,
      excluded,
      cached: false,
      queryDurationMs,
    };

    cache.set(cacheKey, payload);
    return res.json(payload);
  } catch (err) {
    console.error('[S5 Controller] Failed to calculate portfolio performance:', err.message);
    return res.status(500).json({ error: 'Internal server error calculating portfolio performance' });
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
