import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCompareParams,
  computeCompanyMetrics,
  rankComparisons,
  buildDailyCloses,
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
  assert.equal(metrics.startPrice, 102);
  assert.equal(metrics.endPrice, 110);
  assert.equal(metrics.percentChange, 7.84);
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

test('computeCompanyMetrics: reports trading days with no stored price instead of filling them', () => {
  const company = { ticker: 'MSFT', name: 'Microsoft Corporation', sector: 'Technology' };
  const rows = [
    { trade_date: '2026-10-01', high_price: '11', low_price: '9', close_price: '10' },
    { trade_date: '2026-10-05', high_price: '13', low_price: '11', close_price: '12' },
  ];
  const calendar = ['2026-10-01', '2026-10-02', '2026-10-05'];

  const metrics = computeCompanyMetrics(company, rows, calendar);
  assert.equal(metrics.missingDays, 1);
  assert.deepEqual(metrics.missingDates, ['2026-10-02']);
  assert.equal(metrics.percentChange, 20);
  assert.equal(metrics.tradingDays, 2);
});

test('buildDailyCloses: lines up closing prices by trading date, null where missing', () => {
  const rowsByTicker = new Map([
    ['AAPL', [{ trade_date: '2026-10-01', close_price: '100.5' }, { trade_date: '2026-10-02', close_price: '101' }]],
    ['MSFT', [{ trade_date: '2026-10-02', close_price: '400' }]],
  ]);

  const table = buildDailyCloses(['AAPL', 'MSFT'], rowsByTicker, ['2026-10-01', '2026-10-02']);
  assert.deepEqual(table, [
    { trade_date: '2026-10-01', closes: { AAPL: 100.5, MSFT: null } },
    { trade_date: '2026-10-02', closes: { AAPL: 101, MSFT: 400 } },
  ]);
});
