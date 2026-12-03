import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePortfolioParams, computePortfolioPerformance } from '../src/lib/portfolio.js';

test('parsePortfolioParams: parses weighted and unweighted holdings cleanly', () => {
  const res = parsePortfolioParams({
    holdings: ' aapl:60 , msft:40 ',
    startDate: '2026-10-01',
    endDate: '2026-11-30',
    investment: '5000',
  });
  assert.deepEqual(res, {
    holdings: [
      { ticker: 'AAPL', weight: 60 },
      { ticker: 'MSFT', weight: 40 },
    ],
    startDate: '2026-10-01',
    endDate: '2026-11-30',
    investment: 5000,
  });
});

test('parsePortfolioParams: rejects duplicate tickers, invalid weights, and bad dates', () => {
  assert.match(
    parsePortfolioParams({ holdings: 'AAPL:50,AAPL:50', startDate: '2026-10-01', endDate: '2026-11-30' }).error,
    /duplicate/i
  );
  assert.match(
    parsePortfolioParams({ holdings: 'AAPL:-10', startDate: '2026-10-01', endDate: '2026-11-30' }).error,
    /positive number/i
  );
  assert.match(
    parsePortfolioParams({ holdings: 'AAPL:50', startDate: '2026-02-30', endDate: '2026-11-30' }).error,
    /invalid date/i
  );
});

test('computePortfolioPerformance: normalizes weights and computes aggregate return', () => {
  const validHoldings = [
    {
      ticker: 'AAPL',
      weight: 3,
      company: { ticker: 'AAPL', name: 'Apple Inc.', sector: 'Tech' },
      rows: [
        { trade_date: '2026-10-01', open_price: '100', close_price: '100' },
        { trade_date: '2026-10-31', open_price: '118', close_price: '120' },
      ],
    },
    {
      ticker: 'MSFT',
      weight: 1,
      company: { ticker: 'MSFT', name: 'Microsoft', sector: 'Tech' },
      rows: [
        { trade_date: '2026-10-01', open_price: '200', close_price: '200' },
        { trade_date: '2026-10-31', open_price: '182', close_price: '180' },
      ],
    },
  ];

  // Weights 3:1 => 75% AAPL ($7500 -> +20% = $9000), 25% MSFT ($2500 -> -10% = $2250) => Total $11250 (+12.5%)
  const out = computePortfolioPerformance(validHoldings, 10000);
  assert.equal(out.summary.finalValue, 11250);
  assert.equal(out.summary.netProfit, 1250);
  assert.equal(out.summary.totalReturnPct, 12.5);
  assert.equal(out.bestHolding.ticker, 'AAPL');
  assert.equal(out.worstHolding.ticker, 'MSFT');
});

test('computePortfolioPerformance: only annualizes holdings of 30 days or more', () => {
  const company = { ticker: 'AAPL', name: 'Apple Inc.', sector: 'Technology' };
  const holding = (endDate) => [{
    ticker: 'AAPL',
    weight: 1,
    company,
    rows: [
      { trade_date: '2026-10-01', open_price: '100', close_price: '100' },
      { trade_date: endDate, open_price: '102', close_price: '102' },
    ],
  }];

  const short = computePortfolioPerformance(holding('2026-10-05'), 1000);
  assert.equal(short.summary.totalReturnPct, 2);
  assert.equal(short.summary.annualizedReturnPct, null);

  const long = computePortfolioPerformance(holding('2026-11-30'), 1000);
  assert.equal(typeof long.summary.annualizedReturnPct, 'number');
  assert.ok(long.summary.annualizedReturnPct > 2);
});
