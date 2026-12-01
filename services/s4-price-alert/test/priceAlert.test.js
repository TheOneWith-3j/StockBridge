import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAlertParams, evaluatePriceAlerts } from '../src/lib/priceAlert.js';

test('parseAlertParams: accepts valid parameters and applies defaults', () => {
  const res = parseAlertParams({
    ticker: ' aapl ',
    startDate: '2026-10-01',
    endDate: '2026-11-30',
    targetPrice: '350.5',
  });
  assert.deepEqual(res, {
    ticker: 'AAPL',
    startDate: '2026-10-01',
    endDate: '2026-11-30',
    targetPrice: 350.5,
    condition: 'above',
    priceField: 'intraday',
  });
});

test('parseAlertParams: rejects missing, invalid price, bad condition, and bad date', () => {
  assert.match(parseAlertParams({ ticker: 'AAPL' }).error, /missing/i);
  assert.match(
    parseAlertParams({ ticker: 'AAPL', startDate: '2026-10-01', endDate: '2026-11-30', targetPrice: '-10' }).error,
    /positive number/i
  );
  assert.match(
    parseAlertParams({ ticker: 'AAPL', startDate: '2026-10-01', endDate: '2026-11-30', targetPrice: '100', condition: 'equal' }).error,
    /above.*below/i
  );
  assert.match(
    parseAlertParams({ ticker: 'AAPL', startDate: '2026-02-30', endDate: '2026-11-30', targetPrice: '100' }).error,
    /invalid date/i
  );
});

test('evaluatePriceAlerts: detects intraday above hits and tracks first/last dates', () => {
  const rows = [
    { trade_date: '2026-10-01', open_price: '100', high_price: '104', low_price: '99', close_price: '102' },
    { trade_date: '2026-10-02', open_price: '102', high_price: '110', low_price: '101', close_price: '108' },
    { trade_date: '2026-10-05', open_price: '107', high_price: '112', low_price: '106', close_price: '109' },
  ];

  const out = evaluatePriceAlerts(rows, { targetPrice: 110, condition: 'above', priceField: 'intraday' });
  assert.equal(out.triggered, true);
  assert.equal(out.hitCount, 2);
  assert.equal(out.firstTriggeredDate, '2026-10-02');
  assert.equal(out.lastTriggeredDate, '2026-10-05');
  assert.equal(out.periodHigh, 112);
  assert.equal(out.periodLow, 99);
});

test('evaluatePriceAlerts: returns triggered=false when target is never reached', () => {
  const rows = [
    { trade_date: '2026-10-01', open_price: '100', high_price: '104', low_price: '99', close_price: '102' },
  ];

  const out = evaluatePriceAlerts(rows, { targetPrice: 90, condition: 'below', priceField: 'intraday' });
  assert.equal(out.triggered, false);
  assert.equal(out.hitCount, 0);
  assert.equal(out.firstTriggeredDate, null);
});
