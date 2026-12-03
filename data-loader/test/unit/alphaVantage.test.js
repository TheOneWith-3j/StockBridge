import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyResponse, fetchDaily } from '../../src/alphaVantage.js';
import { redact } from '../../src/logger.js';
import { dailyBody, GOOD_DAYS, RATE_LIMIT_BODY, INVALID_SYMBOL_BODY, jsonResponse, silentLog } from './helpers.js';

const noSleep = async () => {};

test('classify: daily series becomes rows with string prices', () => {
  const result = classifyResponse(dailyBody('AAPL', GOOD_DAYS), 'AAPL');
  assert.equal(result.kind, 'data');
  assert.equal(result.rows.length, 3);
  assert.deepEqual(result.rows[0], {
    tradeDate: '2026-11-02',
    open: '100.0000',
    high: '102.5000',
    low: '99.5000',
    close: '101.0000',
    volume: '1000000',
  });
});

test('classify: rate-limit message under Information or Note', () => {
  assert.equal(classifyResponse(RATE_LIMIT_BODY, 'AAPL').kind, 'rate_limited');
  assert.equal(
    classifyResponse({ Note: 'Thank you for using Alpha Vantage! Our standard API call frequency is limited.' }, 'AAPL').kind,
    'rate_limited',
  );
});

test('classify: other Information text is unexpected, not a rate limit', () => {
  const result = classifyResponse({ Information: 'This is a premium endpoint.' }, 'AAPL');
  assert.equal(result.kind, 'unexpected');
});

test('classify: Error Message means invalid symbol', () => {
  assert.equal(classifyResponse(INVALID_SYMBOL_BODY, 'NOPE').kind, 'invalid_symbol');
});

test('classify: empty object, empty series, wrong symbol and non-objects are unexpected', () => {
  assert.equal(classifyResponse({}, 'AAPL').kind, 'unexpected');
  assert.equal(classifyResponse(dailyBody('AAPL', []), 'AAPL').kind, 'unexpected');
  assert.equal(classifyResponse(dailyBody('MSFT', GOOD_DAYS), 'AAPL').kind, 'unexpected');
  assert.equal(classifyResponse(null, 'AAPL').kind, 'unexpected');
  assert.equal(classifyResponse('oops', 'AAPL').kind, 'unexpected');
});

test('fetchDaily: sends the expected query and returns data in one call', async () => {
  let seenUrl;
  const fetchImpl = async (url) => {
    seenUrl = new URL(url);
    return jsonResponse(dailyBody('AAPL', GOOD_DAYS));
  };
  const { result, calls } = await fetchDaily({ ticker: 'AAPL', apiKey: 'k', fetchImpl, sleep: noSleep, log: silentLog });
  assert.equal(calls, 1);
  assert.equal(result.kind, 'data');
  assert.equal(seenUrl.searchParams.get('function'), 'TIME_SERIES_DAILY');
  assert.equal(seenUrl.searchParams.get('symbol'), 'AAPL');
  assert.equal(seenUrl.searchParams.get('outputsize'), 'compact');
});

test('fetchDaily: a rate-limit body is not retried', async () => {
  let n = 0;
  const fetchImpl = async () => {
    n += 1;
    return jsonResponse(RATE_LIMIT_BODY);
  };
  const { result, calls } = await fetchDaily({ ticker: 'AAPL', apiKey: 'k', fetchImpl, sleep: noSleep, log: silentLog });
  assert.equal(result.kind, 'rate_limited');
  assert.equal(calls, 1);
  assert.equal(n, 1);
});

test('fetchDaily: HTTP 500 then success is retried once', async () => {
  let n = 0;
  const fetchImpl = async () => {
    n += 1;
    return n === 1 ? jsonResponse({}, 500) : jsonResponse(dailyBody('AAPL', GOOD_DAYS));
  };
  const { result, calls } = await fetchDaily({ ticker: 'AAPL', apiKey: 'k', fetchImpl, sleep: noSleep, log: silentLog });
  assert.equal(result.kind, 'data');
  assert.equal(calls, 2);
});

test('fetchDaily: gives up after maxRetries network errors and hides the key', async () => {
  const fetchImpl = async () => {
    throw new Error('connect failed for https://x/query?symbol=AAPL&apikey=SECRET123');
  };
  const { result, calls } = await fetchDaily({
    ticker: 'AAPL',
    apiKey: 'SECRET123',
    maxRetries: 3,
    fetchImpl,
    sleep: noSleep,
    log: silentLog,
  });
  assert.equal(calls, 3);
  assert.equal(result.kind, 'unexpected');
  assert.ok(!result.message.includes('SECRET123'));
});

test('redact: removes the api key from any text', () => {
  assert.equal(redact('GET /query?symbol=A&apikey=abc123&x=1'), 'GET /query?symbol=A&apikey=REDACTED&x=1');
});
