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
 * Validate and normalize query parameters for S4 Stock Price Alert.
 */
export function parseAlertParams(queryParams) {
  const { ticker, startDate, endDate, targetPrice, condition = 'above', priceField = 'intraday' } = queryParams || {};

  if (!ticker || !startDate || !endDate || targetPrice === undefined || String(targetPrice).trim() === '') {
    return {
      error: 'Missing required query parameters: ticker, startDate, endDate, targetPrice',
    };
  }

  const cleanTicker = String(ticker).trim().toUpperCase();
  if (!TICKER_REGEX.test(cleanTicker)) {
    return { error: 'Invalid ticker symbol format' };
  }

  const cleanStart = String(startDate).trim();
  const cleanEnd = String(endDate).trim();

  if (!isValidCalendarDate(cleanStart) || !isValidCalendarDate(cleanEnd)) {
    return { error: 'Invalid date format. Expected valid YYYY-MM-DD' };
  }

  if (cleanStart > cleanEnd) {
    return { error: 'startDate cannot be after endDate' };
  }

  const parsedTarget = Number(String(targetPrice).trim());
  if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
    return { error: 'targetPrice must be a positive number' };
  }

  const cleanCondition = String(condition).trim().toLowerCase();
  if (cleanCondition !== 'above' && cleanCondition !== 'below') {
    return { error: 'condition must be either "above" or "below"' };
  }

  const cleanField = String(priceField).trim().toLowerCase();
  if (cleanField !== 'intraday' && cleanField !== 'close') {
    return { error: 'priceField must be either "intraday" or "close"' };
  }

  return {
    ticker: cleanTicker,
    startDate: cleanStart,
    endDate: cleanEnd,
    targetPrice: Number(parsedTarget.toFixed(4)),
    condition: cleanCondition,
    priceField: cleanField,
  };
}

/**
 * Evaluate historical rows against a target price and condition.
 */
export function evaluatePriceAlerts(rows, { targetPrice, condition, priceField }) {
  let periodHigh = -Infinity;
  let periodLow = Infinity;
  const hits = [];

  for (const row of rows) {
    const open = Number(row.open_price);
    const high = Number(row.high_price);
    const low = Number(row.low_price);
    const close = Number(row.close_price);

    if (high > periodHigh) periodHigh = high;
    if (low < periodLow) periodLow = low;

    const evaluatedPrice =
      priceField === 'close'
        ? close
        : condition === 'above'
        ? high
        : low;

    const matched =
      condition === 'above'
        ? evaluatedPrice >= targetPrice
        : evaluatedPrice <= targetPrice;

    if (matched) {
      const rawDate = row.trade_date;
      const dateStr = rawDate instanceof Date
        ? rawDate.toISOString().slice(0, 10)
        : String(rawDate).slice(0, 10);

      hits.push({
        trade_date: dateStr,
        matchedPrice: Number(evaluatedPrice.toFixed(4)),
        open_price: Number(open.toFixed(4)),
        high_price: Number(high.toFixed(4)),
        low_price: Number(low.toFixed(4)),
        close_price: Number(close.toFixed(4)),
      });
    }
  }

  return {
    triggered: hits.length > 0,
    hitCount: hits.length,
    firstTriggeredDate: hits.length > 0 ? hits[0].trade_date : null,
    lastTriggeredDate: hits.length > 0 ? hits[hits.length - 1].trade_date : null,
    periodHigh: rows.length > 0 ? Number(periodHigh.toFixed(4)) : null,
    periodLow: rows.length > 0 ? Number(periodLow.toFixed(4)) : null,
    tradingDaysEvaluated: rows.length,
    hits,
  };
}
