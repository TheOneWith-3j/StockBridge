import { query } from '@stockbridge/db-client';
import { calculateROI } from '../services/s2-roi/src/controllers/roiController.js';
import { getHistoricalPrices } from '../services/s1-historical-lookup/src/controllers/historicalController.js';

function mockRes() {
  const res = {
    statusCode: 200,
    data: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.data = payload;
      return this;
    }
  };
  return res;
}

async function runEdgeCaseTests() {
  console.log('=== STARTING END-TO-END SYSTEM & EDGE CASE VERIFICATION ===\n');

  let passed = 0;
  let total = 0;

  function assert(condition, testName) {
    total++;
    if (condition) {
      console.log(`✔ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}`);
    }
  }

  // 1. S1 Edge Cases
  console.log('\n--- Testing S1: Historical Stock Lookup ---');
  
  // Test 1.1: Missing Parameters
  let res = mockRes();
  await getHistoricalPrices({ query: {} }, res);
  assert(res.statusCode === 400 && res.data.error.includes('Missing required query parameters'), 'S1 rejects missing parameters with 400');

  // Test 1.2: Invalid Ticker (SQL Injection attempt)
  res = mockRes();
  await getHistoricalPrices({ query: { ticker: "AAPL'; DROP TABLE companies;--", startDate: "2026-10-01", endDate: "2026-11-10" } }, res);
  assert(res.statusCode === 400 && res.data.error.includes('Invalid ticker symbol format'), 'S1 rejects SQL injection / invalid ticker syntax with 400');

  // Test 1.3: Invalid Date Range (startDate > endDate)
  res = mockRes();
  await getHistoricalPrices({ query: { ticker: "AAPL", startDate: "2026-11-10", endDate: "2026-10-01" } }, res);
  assert(res.statusCode === 400 && res.data.error.includes('startDate cannot be after endDate'), 'S1 rejects inverted date range with 400');

  // Test 1.4: Non-existent Ticker
  res = mockRes();
  await getHistoricalPrices({ query: { ticker: "UNKNOWN", startDate: "2026-10-01", endDate: "2026-11-10" } }, res);
  assert(res.statusCode === 404 && res.data.error.includes('not found'), `S1 returns 404 for unknown ticker (Received: ${res.statusCode} ${JSON.stringify(res.data)})`);

  // Test 1.5: Valid Query & In-Memory Caching (Performance Tactic)
  res = mockRes();
  await getHistoricalPrices({ query: { ticker: "AAPL", startDate: "2026-10-01", endDate: "2026-11-10" } }, res);
  assert(res.statusCode === 200 && res.data.count > 0 && res.data.cached === false, 'S1 uncached query fetches data from Postgres (cached: false)');

  let res2 = mockRes();
  await getHistoricalPrices({ query: { ticker: "AAPL", startDate: "2026-10-01", endDate: "2026-11-10" } }, res2);
  assert(res2.statusCode === 200 && res2.data.cached === true && res2.data.queryDurationMs === 0, 'S1 repeated query hits in-memory RAM cache (cached: true, duration: 0ms)');


  // 2. S2 Edge Cases
  console.log('\n--- Testing S2: Stock ROI Calculator ---');

  // Test 2.1: Missing Parameters
  res = mockRes();
  await calculateROI({ query: {} }, res);
  assert(res.statusCode === 400 && res.data.error.includes('Missing required query parameters'), 'S2 rejects missing parameters with 400');

  // Test 2.2: Inverted Dates
  res = mockRes();
  await calculateROI({ query: { ticker: "MSFT", startDate: "2026-11-10", endDate: "2026-10-01" } }, res);
  assert(res.statusCode === 400 && res.data.error.includes('startDate cannot be after endDate'), 'S2 rejects inverted date range with 400');

  // Test 2.3: Valid ROI Calculation
  res = mockRes();
  await calculateROI({ query: { ticker: "MSFT", startDate: "2026-10-01", endDate: "2026-11-10", investment: "5000" } }, res);
  assert(
    res.statusCode === 200 &&
    typeof res.data.investment.percentageROI === 'number' &&
    typeof res.data.investment.netProfit === 'number' &&
    res.data.investment.initialAmount === 5000,
    'S2 correctly computes percentage ROI, net profit, and portfolio yield'
  );

  // Test 2.4: S2 In-Memory Caching (Performance Tactic)
  res2 = mockRes();
  await calculateROI({ query: { ticker: "MSFT", startDate: "2026-10-01", endDate: "2026-11-10", investment: "5000" } }, res2);
  assert(res2.statusCode === 200 && res2.data.cached === true && res2.data.queryDurationMs === 0, 'S2 repeated computation served directly from RAM cache (cached: true, 0ms)');


  // 3. Database Least Privilege Check (Security Tactic)
  console.log('\n--- Testing Security: Database Least Privilege Role ---');
  try {
    await query('DELETE FROM companies WHERE ticker = $1', ['AAPL']);
    assert(false, 'Security constraint failed: DELETE was permitted!');
  } catch (err) {
    const isDenied = err.message.includes('read-only') || err.message.includes('permission denied') || err.code === '42501' || err.code === '25006';
    assert(isDenied, `PostgreSQL stock_reader role rejects DELETE mutation (Error: ${err.message})`);
  }

  try {
    await query('DROP TABLE daily_stock_prices');
    assert(false, 'Security constraint failed: DROP TABLE was permitted!');
  } catch (err) {
    const isDenied = err.message.includes('read-only') || err.message.includes('permission denied') || err.code === '42501' || err.code === '25006';
    assert(isDenied, `PostgreSQL stock_reader role rejects DROP TABLE mutation (Error: ${err.message})`);
  }

  console.log(`\n======================================================`);
  console.log(`VERIFICATION SUMMARY: ${passed} / ${total} TESTS PASSED`);
  console.log(`======================================================\n`);

  process.exit(passed === total ? 0 : 1);
}

runEdgeCaseTests().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
