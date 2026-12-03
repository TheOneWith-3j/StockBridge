export const SHORT_WINDOW = 20;
export const LONG_WINDOW = 50;
// FR3: the averages count as "Sideways" while they are within 1% of each other.
export const SIDEWAYS_BAND = 0.01;

export const Trend = Object.freeze({
  UP: 'Uptrend',
  DOWN: 'Downtrend',
  SIDEWAYS: 'Sideways',
  INSUFFICIENT: 'Insufficient data',
});

// Simple moving average of `values` over `window` entries ending at `endIndex`,
// or null when there are not enough earlier values.
export function simpleMovingAverage(values, window, endIndex) {
  if (endIndex + 1 < window) return null;
  let sum = 0;
  for (let i = endIndex - window + 1; i <= endIndex; i++) {
    sum += values[i];
  }
  return Number((sum / window).toFixed(4));
}

export function classifyTrend(sma20, sma50) {
  if (sma20 === null || sma50 === null) return Trend.INSUFFICIENT;
  const gap = (sma20 - sma50) / sma50;
  if (Math.abs(gap) <= SIDEWAYS_BAND) return Trend.SIDEWAYS;
  return gap > 0 ? Trend.UP : Trend.DOWN;
}

function toDateString(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

// `rows` are ascending {trade_date, close_price} and may start before
// `startDate` so the averages have their lookback history.
export function buildSeries(rows, startDate, endDate) {
  const closes = rows.map((r) => Number(r.close_price));
  const series = [];

  rows.forEach((row, i) => {
    const tradeDate = toDateString(row.trade_date);
    if (tradeDate < startDate || tradeDate > endDate) return;
    series.push({
      trade_date: tradeDate,
      close: Number(closes[i].toFixed(4)),
      sma20: simpleMovingAverage(closes, SHORT_WINDOW, i),
      sma50: simpleMovingAverage(closes, LONG_WINDOW, i),
    });
  });

  return series;
}

// FR2.2: explain missing averages instead of showing misleading numbers.
export function lookbackNotice(series) {
  const missing50 = series.filter((p) => p.sma50 === null);
  if (missing50.length === 0) return null;

  const first = missing50[0].trade_date;
  const last = missing50[missing50.length - 1].trade_date;
  const days = missing50.length === 1 ? first : `${first} to ${last}`;
  return `The ${LONG_WINDOW}-day average needs ${LONG_WINDOW} trading days of price history, which the stored data `
    + `does not have for ${days}, so it is left blank there. Choose a later start date for a full comparison.`;
}
