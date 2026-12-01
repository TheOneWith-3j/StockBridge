import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCompareParams,
  computeCompanyMetrics,
  rankComparisons,
} from '../src/lib/compare.js';

test('parseCompareParams: normalizes, deduplicates, and accepts valid params', () => {
  const result = parseCompareParams({
    tickers: ' aapl, msft , AAPL, googl ',
    startDate: '2026-10-01',
    endDate: '2026-11-10',
  });
  assert.deepEqual(result, {
    tickers: ['AAPL', 'MSFT', 'GOOGL'],
    startDate: '2026-10-01',
    endDate: '2026-11-10',
  });
});

test('parseCompareParams: rejects fewer than 2 distinct tickers', () => {
  const result = parseCompareParams({
    tickers: 'AAPL, aapl',
    startDate: '2026-10-01',
    endDate: '2026-11-10',
  });
  assert.match(result.error, /at least 2/i);
});

test('parseCompareParams: rejects invalid ticker format', () => {
  const result = parseCompareParams({
    tickers: 'AAPL, BAD$1',
    startDate: '2026-10-01',
    endDate: '2026-11-10',
  });
  assert.match(result.error, /invalid ticker/i);
});

test('parseCompareParams: rejects invalid calendar date and reversed range', () => {
  const badDate = parseCompareParams({
    tickers: 'AAPL,MSFT',
    startDate: '2026-02-30',
    endDate: '2026-11-10',
  });
  assert.match(badDate.error, /invalid date/i);

  const reversed = parseCompareParams({
    tickers: 'AAPL,MSFT',
    startDate: '2026-11-10',
    endDate: '2026-10-01',
  });
  assert.match(reversed.error, /after endDate/i);
});

test('computeCompanyMetrics: computes accurate return, high, low, and avgClose', () => {
  const company = { ticker: 'AAPL', name: 'Apple Inc.', sector: 'Technology', currency: 'USD' };
  const rows = [
    { trade_date: '2026-10-01', open_price: '100.00', high_price: '105.00', low_price: '98.00', close_price: '102.00' },
    { trade_date: '2026-10-02', open_price: '102.00', high_price: '112.00', low_price: '101.00', close_price: '110.00' },
  ];

  const metrics = computeCompanyMetrics(company, rows);
  assert.equal(metrics.startPrice, 100);
  assert.equal(metrics.endPrice, 110);
  assert.equal(metrics.percentChange, 10);
  assert.equal(metrics.periodHigh, 112);
  assert.equal(metrics.periodLow, 98);
  assert.equal(metrics.avgClose, 106);
  assert.equal(metrics.tradingDays, 2);
});

test('rankComparisons: sorts descending by percentChange with ticker tie-breaker', () => {
  const ranked = rankComparisons([
    { ticker: 'MSFT', percentChange: 5.5 },
    { ticker: 'AAPL', percentChange: 12.0 },
    { ticker: 'AMZN', percentChange: 5.5 },
  ]);

  assert.deepEqual(
    ranked.map((r) => ({ rank: r.rank, ticker: r.ticker })),
    [
      { rank: 1, ticker: 'AAPL' },
      { rank: 2, ticker: 'AMZN' },
      { rank: 3, ticker: 'MSFT' },
    ]
  );
});
