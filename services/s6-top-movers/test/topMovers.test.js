import test from 'node:test';
import assert from 'node:assert/strict';
import { parseParams, checkRange, rankMovers } from '../src/lib/topMovers.js';

const RANGE = { firstDay: '2026-06-22', lastDay: '2026-11-10', startDay: '2026-09-04', endDay: '2026-11-06' };

const row = (ticker, start, end) => ({
  ticker,
  name: `${ticker} Inc.`,
  start_price: start === null ? null : start.toFixed(4),
  end_price: end === null ? null : end.toFixed(4),
  pct_change: start === null || end === null ? null : (((end - start) / start) * 100).toFixed(2),
});

test('parseParams uses a default limit of 5', () => {
  assert.deepEqual(parseParams({ startDate: '2026-09-05', endDate: '2026-11-08' }), {
    startDate: '2026-09-05',
    endDate: '2026-11-08',
    limit: 5,
  });
});

test('parseParams accepts a limit from 5 to 20', () => {
  assert.equal(parseParams({ startDate: '2026-09-05', endDate: '2026-11-08', limit: '5' }).limit, 5);
  assert.equal(parseParams({ startDate: '2026-09-05', endDate: '2026-11-08', limit: '20' }).limit, 20);
});

test('parseParams rejects a bad limit', () => {
  for (const limit of ['4', '21', '7.5', 'abc', '-5']) {
    assert.match(parseParams({ startDate: '2026-09-05', endDate: '2026-11-08', limit }).error, /limit must be/);
  }
});

test('parseParams rejects missing and invalid dates', () => {
  assert.match(parseParams({ endDate: '2026-11-08' }).error, /Missing required/);
  assert.match(parseParams({ startDate: '2026-09-05' }).error, /Missing required/);
  assert.match(parseParams({ startDate: '09/05/2026', endDate: '2026-11-08' }).error, /Invalid date/);
  assert.match(parseParams({ startDate: '2026-02-30', endDate: '2026-11-08' }).error, /Invalid date/);
});

test('parseParams rejects an end date before the start date', () => {
  assert.match(parseParams({ startDate: '2026-11-08', endDate: '2026-09-05' }).error, /cannot be before/);
});

test('checkRange passes when dates are inside the stored range', () => {
  assert.equal(checkRange({ startDate: '2026-09-05', endDate: '2026-11-08' }, RANGE), null);
});

test('checkRange rejects dates outside the stored range', () => {
  assert.match(checkRange({ startDate: '2026-01-01', endDate: '2026-11-08' }, RANGE), /between 2026-06-22 and 2026-11-10/);
  assert.match(checkRange({ startDate: '2026-09-05', endDate: '2026-12-25' }, RANGE), /outside the stored data range/);
});

test('checkRange rejects a range that lands on one trading day', () => {
  const range = { ...RANGE, startDay: '2026-11-06', endDay: '2026-11-06' };
  assert.match(checkRange({ startDate: '2026-11-07', endDate: '2026-11-08' }, range), /same trading day/);
});

test('checkRange reports an empty database', () => {
  const range = { firstDay: null, lastDay: null, startDay: null, endDay: null };
  assert.match(checkRange({ startDate: '2026-09-05', endDate: '2026-11-08' }, range), /No price data/);
});

test('rankMovers sorts gainers and losers and respects the limit', () => {
  const rows = [
    row('AAA', 100, 110),
    row('BBB', 100, 130),
    row('CCC', 100, 90),
    row('DDD', 100, 70),
    row('EEE', 100, 120),
    row('FFF', 100, 95),
  ];
  const result = rankMovers(rows, 2);

  assert.deepEqual(result.gainers.map((g) => g.ticker), ['BBB', 'EEE']);
  assert.deepEqual(result.losers.map((l) => l.ticker), ['DDD', 'CCC']);
  assert.deepEqual(result.gainers[0], {
    rank: 1,
    ticker: 'BBB',
    name: 'BBB Inc.',
    startPrice: 100,
    endPrice: 130,
    percentChange: 30,
  });
  assert.equal(result.losers[0].percentChange, -30);
  assert.equal(result.tickersCompared, 6);
});

test('rankMovers never lists a gainer as a loser', () => {
  const rows = [row('AAA', 100, 110), row('BBB', 100, 105), row('CCC', 100, 100)];
  const result = rankMovers(rows, 5);

  assert.deepEqual(result.gainers.map((g) => g.ticker), ['AAA', 'BBB']);
  assert.deepEqual(result.losers, []);
});

test('rankMovers leaves out tickers with a missing price', () => {
  const rows = [row('AAA', 100, 110), row('BBB', null, 50), row('CCC', 100, null)];
  const result = rankMovers(rows, 5);

  assert.deepEqual(result.excluded, ['BBB', 'CCC']);
  assert.equal(result.tickersCompared, 1);
  assert.deepEqual(result.gainers.map((g) => g.ticker), ['AAA']);
});

test('rankMovers breaks ties by ticker', () => {
  const rows = [row('ZZZ', 100, 110), row('AAA', 100, 110)];
  assert.deepEqual(rankMovers(rows, 5).gainers.map((g) => g.ticker), ['AAA', 'ZZZ']);
});
