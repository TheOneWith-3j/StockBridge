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

/**
 * Validate and normalize query parameters for S3 Company Comparison.
 */
export function parseCompareParams(queryParams) {
  const { tickers, startDate, endDate } = queryParams || {};

  if (!tickers || !startDate || !endDate) {
    return {
      error: 'Missing required query parameters: tickers, startDate, endDate (YYYY-MM-DD)',
    };
  }

  const rawList = String(tickers)
    .split(',')
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);

  const uniqueTickers = [...new Set(rawList)];

  if (uniqueTickers.length < 2) {
    return { error: 'Please provide at least 2 distinct ticker symbols to compare' };
  }

  if (uniqueTickers.length > 10) {
    return { error: 'You can compare at most 10 companies at once' };
  }

  const invalidTicker = uniqueTickers.find((t) => !TICKER_REGEX.test(t));
  if (invalidTicker) {
    return { error: `Invalid ticker symbol format: ${invalidTicker}` };
  }

  const cleanStart = String(startDate).trim();
  const cleanEnd = String(endDate).trim();

  if (!isValidCalendarDate(cleanStart) || !isValidCalendarDate(cleanEnd)) {
    return { error: 'Invalid date format. Expected valid YYYY-MM-DD' };
  }

  if (cleanStart > cleanEnd) {
    return { error: 'startDate cannot be after endDate' };
  }

  return {
    tickers: uniqueTickers,
    startDate: cleanStart,
    endDate: cleanEnd,
  };
}

function toDateString(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

/**
 * Compute comparison metrics for a single company's sorted price rows.
 * Every company uses the same rule (FR2.1): first and last closing price in
 * the range. Trading days with no stored price are reported, never filled.
 */
export function computeCompanyMetrics(company, rows, tradingDates = []) {
  if (!rows || rows.length === 0) {
    return null;
  }

  const first = rows[0];
  const last = rows[rows.length - 1];

  const startPrice = Number(first.close_price);
  const endPrice = Number(last.close_price);
  const percentChange = startPrice > 0 ? ((endPrice - startPrice) / startPrice) * 100 : 0;

  let periodHigh = -Infinity;
  let periodLow = Infinity;
  let closeSum = 0;

  for (const row of rows) {
    const high = Number(row.high_price);
    const low = Number(row.low_price);
    const close = Number(row.close_price);
    if (high > periodHigh) periodHigh = high;
    if (low < periodLow) periodLow = low;
    closeSum += close;
  }

  const avgClose = closeSum / rows.length;
  const pricedDates = new Set(rows.map((r) => toDateString(r.trade_date)));
  const missingDates = tradingDates.filter((d) => !pricedDates.has(d));

  return {
    ticker: company.ticker,
    name: company.name,
    sector: company.sector,
    currency: company.currency || 'USD',
    startDate: toDateString(first.trade_date),
    endDate: toDateString(last.trade_date),
    startPrice: Number(startPrice.toFixed(4)),
    endPrice: Number(endPrice.toFixed(4)),
    percentChange: Number(percentChange.toFixed(2)),
    periodHigh: Number(periodHigh.toFixed(4)),
    periodLow: Number(periodLow.toFixed(4)),
    avgClose: Number(avgClose.toFixed(4)),
    tradingDays: rows.length,
    missingDays: missingDates.length,
    missingDates,
  };
}

/**
 * Daily closing prices matched by trading date (FR2). A company with no
 * price on a date gets null for that date.
 */
export function buildDailyCloses(tickers, rowsByTicker, tradingDates) {
  const closesByTicker = new Map(
    tickers.map((t) => [
      t,
      new Map((rowsByTicker.get(t) ?? []).map((r) => [toDateString(r.trade_date), Number(r.close_price)])),
    ])
  );

  return tradingDates.map((date) => {
    const closes = {};
    for (const t of tickers) {
      const close = closesByTicker.get(t).get(date);
      closes[t] = close === undefined ? null : Number(close.toFixed(4));
    }
    return { trade_date: date, closes };
  });
}

/**
 * Rank compared companies descending by percentChange and tie-break by ticker.
 */
export function rankComparisons(metricsList) {
  const sorted = [...metricsList].sort((a, b) => {
    if (b.percentChange !== a.percentChange) {
      return b.percentChange - a.percentChange;
    }
    return a.ticker.localeCompare(b.ticker);
  });

  return sorted.map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));
}
