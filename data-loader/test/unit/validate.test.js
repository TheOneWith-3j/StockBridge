import test from 'node:test';
import assert from 'node:assert/strict';
import { rowProblem, validateSeries, findSuspectJumps, marketClock } from '../../src/validate.js';

const good = { tradeDate: '2026-11-03', open: '101.0000', high: '103.0000', low: '100.0000', close: '102.0000', volume: '1100000' };
const withChange = (change) => ({ ...good, ...change });

const AFTER_CLOSE = new Date('2026-11-07T01:00:00Z');
const MID_SESSION = new Date('2026-11-06T16:00:00Z');

test('a well-formed row passes', () => {
  assert.equal(rowProblem(good), null);
});

test('zero and negative prices are rejected', () => {
  assert.match(rowProblem(withChange({ close: '0.0000' })), /zero or negative/);
  assert.match(rowProblem(withChange({ open: '-5.00' })), /not a number/);
});

test('non-numeric and missing values are rejected', () => {
  assert.match(rowProblem(withChange({ high: 'abc' })), /not a number/);
  assert.match(rowProblem(withChange({ low: undefined })), /not a number/);
  assert.match(rowProblem(withChange({ volume: '12.5' })), /whole number/);
  assert.match(rowProblem(withChange({ volume: '-3' })), /whole number/);
});

test('high below low, and prices outside the high/low range, are rejected', () => {
  assert.match(rowProblem(withChange({ high: '99.0000', low: '100.0000', open: '99.5000', close: '99.5000' })), /high is below low/);
  assert.match(rowProblem(withChange({ open: '104.0000' })), /high is below open or close/);
  assert.match(rowProblem(withChange({ close: '99.0000' })), /low is above open or close/);
});

test('bad dates and weekends are rejected', () => {
  assert.match(rowProblem(withChange({ tradeDate: '2026-02-30' })), /invalid date/);
  assert.match(rowProblem(withChange({ tradeDate: '11/03/2026' })), /invalid date/);
  assert.match(rowProblem(withChange({ tradeDate: '2026-11-07' })), /weekend/);
});

test('zero volume is allowed', () => {
  assert.equal(rowProblem(withChange({ volume: '0' })), null);
});

test('validateSeries sorts ascending and separates rejected rows', () => {
  const rows = [
    withChange({ tradeDate: '2026-11-05' }),
    withChange({ tradeDate: '2026-11-03' }),
    withChange({ tradeDate: '2026-11-04', close: '0' }),
  ];
  const { valid, rejected, heldBack } = validateSeries(rows, { now: AFTER_CLOSE });
  assert.deepEqual(valid.map((r) => r.tradeDate), ['2026-11-03', '2026-11-05']);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].tradeDate, '2026-11-04');
  assert.deepEqual(heldBack, []);
});

test('validateSeries rejects duplicate and future dates', () => {
  const rows = [good, { ...good }, withChange({ tradeDate: '2026-11-10' })];
  const { valid, rejected } = validateSeries(rows, { now: AFTER_CLOSE });
  assert.equal(valid.length, 1);
  assert.deepEqual(rejected.map((r) => r.reason).sort(), ['date is in the future', 'duplicate date']);
});

test("today's bar is held back while the market is open and kept after the close", () => {
  const today = withChange({ tradeDate: '2026-11-06' });
  const open = validateSeries([good, today], { now: MID_SESSION });
  assert.deepEqual(open.valid.map((r) => r.tradeDate), ['2026-11-03']);
  assert.deepEqual(open.heldBack, ['2026-11-06']);
  assert.equal(open.rejected.length, 0);

  const closed = validateSeries([good, today], { now: AFTER_CLOSE });
  assert.deepEqual(closed.valid.map((r) => r.tradeDate), ['2026-11-03', '2026-11-06']);
});

test('marketClock reports the New York date, not the UTC date', () => {
  assert.deepEqual(marketClock(AFTER_CLOSE), { today: '2026-11-06', hour: 20 });
});

test('findSuspectJumps flags a split-sized move and ignores normal ones', () => {
  const rows = [
    withChange({ tradeDate: '2026-11-02', close: '200.0000' }),
    withChange({ tradeDate: '2026-11-03', close: '205.0000' }),
    withChange({ tradeDate: '2026-11-04', close: '101.0000' }),
    withChange({ tradeDate: '2026-11-05', close: '103.0000' }),
  ];
  assert.deepEqual(findSuspectJumps(rows), ['2026-11-04']);
});
