import { query } from '@stockbridge/db-client';
import { LRUCache } from '../cache/lruCache.js';
import {
  parseCompareParams,
  computeCompanyMetrics,
  rankComparisons,
  buildDailyCloses,
} from '../lib/compare.js';

const cache = new LRUCache(100, 5 * 60 * 1000);
const SERVICE_ID = 's3-company-comparison';

export async function compareCompanies(req, res) {
  const parsed = parseCompareParams(req.query);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }

  const { tickers, startDate, endDate } = parsed;
  const cacheKey = `${[...tickers].sort().join(',')}:${startDate}:${endDate}`;
  const cachedData = cache.get(cacheKey);
  if (cachedData) {
    return res.json({
      ...cachedData,
      cached: true,
      queryDurationMs: 0,
    });
  }

  try {
    const companiesResult = await query(
      `SELECT ticker, name, sector, currency
       FROM companies
       WHERE ticker = ANY($1::text[])`,
      [tickers]
    );

    const companyMap = new Map(
      companiesResult.rows.map((c) => [c.ticker, c])
    );

    const pricesResult = await query(
      `SELECT ticker, trade_date, open_price, high_price, low_price, close_price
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

    const calendarResult = await query(
      `SELECT to_char(trade_date, 'YYYY-MM-DD') AS trade_date
       FROM trading_days
       WHERE trade_date >= $1 AND trade_date <= $2
       ORDER BY trade_date ASC`,
      [startDate, endDate]
    );

    // trading calendar, plus any date a company has that the calendar lacks
    const dateSet = new Set(calendarResult.rows.map((r) => r.trade_date));
    for (const row of pricesResult.rows) dateSet.add(String(row.trade_date).slice(0, 10));
    const tradingDates = [...dateSet].sort();

    const metricsList = [];
    const excluded = [];

    for (const t of tickers) {
      const company = companyMap.get(t);
      const rows = rowsByTicker.get(t);
      if (!company) {
        excluded.push({ ticker: t, reason: 'Ticker not found' });
        continue;
      }
      if (!rows || rows.length === 0) {
        excluded.push({ ticker: t, reason: 'No price data in selected date range' });
        continue;
      }
      metricsList.push(computeCompanyMetrics(company, rows, tradingDates));
    }

    if (metricsList.length < 2) {
      return res.status(404).json({
        error: 'At least 2 valid companies with price data in the selected range are required for comparison',
        excluded,
      });
    }

    const comparisons = rankComparisons(metricsList);
    const comparedTickers = comparisons.map((c) => c.ticker);
    const queryDurationMs =
      (companiesResult.durationMs || 0) +
      (pricesResult.durationMs || 0) +
      (calendarResult.durationMs || 0);

    const payload = {
      serviceId: SERVICE_ID,
      requestedRange: { startDate, endDate },
      count: comparisons.length,
      bestPerformer: comparisons[0],
      worstPerformer: comparisons[comparisons.length - 1],
      comparisons,
      tradingDaysInRange: tradingDates.length,
      dailyCloses: buildDailyCloses(comparedTickers, rowsByTicker, tradingDates),
      excluded,
      cached: false,
      queryDurationMs,
    };

    cache.set(cacheKey, payload);
    return res.json(payload);
  } catch (err) {
    console.error('[S3 Controller] Failed to compare companies:', err.message);
    return res.status(500).json({ error: 'Internal server error comparing companies' });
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
