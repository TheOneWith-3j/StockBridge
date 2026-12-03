import { query } from '@stockbridge/db-client';
import { LRUCache } from '../cache/lruCache.js';

const cache = new LRUCache(100, 5 * 60 * 1000);
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TICKER_REGEX = /^[A-Z]{1,10}$/;
const SERVICE_ID = 's2-roi-calculator';
export const MIN_DAYS_TO_ANNUALIZE = 30;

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

export async function calculateROI(req, res) {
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

  const cleanStart = String(startDate).trim();
  const cleanEnd = String(endDate).trim();

  if (!isValidCalendarDate(cleanStart) || !isValidCalendarDate(cleanEnd)) {
    return res.status(400).json({ error: 'Invalid date format. Expected valid YYYY-MM-DD' });
  }

  if (cleanStart > cleanEnd) {
    return res.status(400).json({ error: 'startDate cannot be after endDate' });
  }

  let initialAmount = 10000;
  if (investment !== undefined && String(investment).trim() !== '') {
    const parsedInvestment = Number(String(investment).trim());
    if (!Number.isFinite(parsedInvestment) || parsedInvestment <= 0) {
      return res.status(400).json({ error: 'Initial investment must be a positive number' });
    }
    initialAmount = parsedInvestment;
  }

  const cacheKey = `${cleanTicker}:${cleanStart}:${cleanEnd}:${initialAmount}`;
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

    const startPriceResult = await query(
      `SELECT trade_date, open_price, close_price 
       FROM daily_stock_prices 
       WHERE ticker = $1 AND trade_date >= $2 AND trade_date <= $3
       ORDER BY trade_date ASC 
       LIMIT 1`,
      [cleanTicker, cleanStart, cleanEnd]
    );

    const endPriceResult = await query(
      `SELECT trade_date, open_price, close_price 
       FROM daily_stock_prices 
       WHERE ticker = $1 AND trade_date >= $2 AND trade_date <= $3
       ORDER BY trade_date DESC 
       LIMIT 1`,
      [cleanTicker, cleanStart, cleanEnd]
    );

    if (startPriceResult.rowCount === 0 || endPriceResult.rowCount === 0) {
      return res.status(404).json({
        error: `Insufficient trading price data for ${cleanTicker} between ${cleanStart} and ${cleanEnd}`,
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

    const startDay = new Date(startRow.trade_date);
    const endDay = new Date(endRow.trade_date);
    const diffTime = Math.abs(endDay.getTime() - startDay.getTime());
    const daysHeld = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

    // Compounding a few days of movement to a full year gives meaningless
    // figures, so the annual rate is only reported for longer holdings.
    const annualizedROI = daysHeld >= MIN_DAYS_TO_ANNUALIZE
      ? (Math.pow(sellPrice / buyPrice, 365 / daysHeld) - 1) * 100
      : null;

    const queryDurationMs = (startPriceResult.durationMs || 0) + (endPriceResult.durationMs || 0);

    const payload = {
      serviceId: SERVICE_ID,
      company,
      investment: {
        initialAmount: Number(initialAmount.toFixed(2)),
        finalValue: Number(finalValue.toFixed(2)),
        netProfit: Number(netProfit.toFixed(2)),
        percentageROI: Number(percentageROI.toFixed(2)),
        annualizedROI: annualizedROI === null ? null : Number(annualizedROI.toFixed(2)),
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

    cache.set(cacheKey, payload);
    return res.json(payload);
  } catch (err) {
    console.error('[S2 Controller] Failed to calculate ROI:', err.message);
    return res.status(500).json({ error: 'Internal server error calculating stock ROI' });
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
