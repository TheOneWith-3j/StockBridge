import assert from 'node:assert/strict';
import test from 'node:test';
import { TICKERS } from '../../../client/shared/tickerCatalog.js';
import { loadTickers, selectTickers } from '../../src/config.js';

test('client and loader use the same ticker catalog', () => {
  assert.deepEqual(TICKERS, loadTickers());
});

test('ticker selection accepts configured symbols and rejects empty, duplicate, or unknown symbols', () => {
  const available = loadTickers();
  assert.deepEqual(
    selectTickers(available, ['MSFT', 'AAPL']).map(({ ticker }) => ticker),
    ['AAPL', 'MSFT'],
  );
  assert.throws(() => selectTickers(available, []), /at least one/);
  assert.throws(() => selectTickers(available, ['AAPL', 'AAPL']), /Duplicate/);
  assert.throws(() => selectTickers(available, ['NOT-A-TICKER']), /Unknown/);
});
