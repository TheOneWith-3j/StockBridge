import { redact } from './logger.js';

const BASE_URL = 'https://www.alphavantage.co/query';
const RATE_LIMIT_PATTERN = /rate limit|requests per day|call frequency|calls per minute/i;

export function classifyResponse(body, ticker) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { kind: 'unexpected', message: 'Response was not a JSON object' };
  }

  const notice = body.Note ?? body.Information;
  if (typeof notice === 'string') {
    return RATE_LIMIT_PATTERN.test(notice)
      ? { kind: 'rate_limited', message: redact(notice) }
      : { kind: 'unexpected', message: redact(notice) };
  }

  if (typeof body['Error Message'] === 'string') {
    return { kind: 'invalid_symbol', message: redact(body['Error Message']) };
  }

  const series = body['Time Series (Daily)'];
  if (series === null || typeof series !== 'object') {
    return { kind: 'unexpected', message: `No daily time series in response (keys: ${Object.keys(body).join(', ')})` };
  }

  const returnedSymbol = body['Meta Data']?.['2. Symbol'];
  if (typeof returnedSymbol === 'string' && returnedSymbol.toUpperCase() !== ticker.toUpperCase()) {
    return { kind: 'unexpected', message: `Asked for ${ticker} but response is for ${returnedSymbol}` };
  }

  const rows = Object.entries(series).map(([tradeDate, v]) => ({
    tradeDate,
    open: v?.['1. open'],
    high: v?.['2. high'],
    low: v?.['3. low'],
    close: v?.['4. close'],
    volume: v?.['5. volume'],
  }));

  if (rows.length === 0) return { kind: 'unexpected', message: 'Daily time series was empty' };
  return { kind: 'data', rows };
}

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchDaily({
  ticker,
  apiKey,
  outputSize = 'compact',
  maxRetries = 3,
  backoffMs = 2_000,
  timeoutMs = 30_000,
  fetchImpl = fetch,
  sleep = defaultSleep,
  log,
}) {
  const url = new URL(BASE_URL);
  url.searchParams.set('function', 'TIME_SERIES_DAILY');
  url.searchParams.set('symbol', ticker);
  url.searchParams.set('outputsize', outputSize);
  url.searchParams.set('apikey', apiKey);

  let calls = 0;
  let lastError = 'no attempt made';

  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    calls += 1;
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) {
        return { result: { kind: 'unexpected', message: `HTTP ${res.status}` }, calls };
      }
      const body = await res.json();
      return { result: classifyResponse(body, ticker), calls };
    } catch (err) {
      lastError = redact(err?.message ?? err);
      log?.warn('fetch_retry', { ticker, attempt, maxRetries, error: lastError });
      if (attempt < maxRetries) await sleep(backoffMs * 2 ** (attempt - 1));
    }
  }

  return { result: { kind: 'unexpected', message: `Gave up after ${calls} attempts: ${lastError}` }, calls };
}
