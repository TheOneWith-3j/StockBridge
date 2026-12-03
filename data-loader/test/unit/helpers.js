export const silentLog = { debug() {}, info() {}, warn() {}, error() {} };

export function dailyBody(ticker, days) {
  const series = {};
  for (const [date, o, h, l, c, v] of days) {
    series[date] = { '1. open': o, '2. high': h, '3. low': l, '4. close': c, '5. volume': v };
  }
  return {
    'Meta Data': { '1. Information': 'Daily Prices', '2. Symbol': ticker },
    'Time Series (Daily)': series,
  };
}

export const RATE_LIMIT_BODY = {
  Information:
    'We have detected your API key and our standard API rate limit is 25 requests per day. Please subscribe to a premium plan.',
};

export const INVALID_SYMBOL_BODY = {
  'Error Message': 'Invalid API call. Please retry or visit the documentation for TIME_SERIES_DAILY.',
};

export const GOOD_DAYS = [
  ['2026-11-02', '100.0000', '102.5000', '99.5000', '101.0000', '1000000'],
  ['2026-11-03', '101.0000', '103.0000', '100.0000', '102.0000', '1100000'],
  ['2026-11-04', '102.0000', '104.0000', '101.5000', '103.5000', '1200000'],
];

export function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

export function createFakeStore({ recentlyLoaded = [], lockAvailable = true } = {}) {
  const state = {
    prices: new Map(),
    items: [],
    runs: [],
    companies: [],
    tradingDaysRefreshed: 0,
  };

  const store = {
    state,
    acquireRunLock: async () => lockAvailable,
    startRun: async (_client, source) => {
      state.runs.push({ id: state.runs.length + 1, source, status: 'running' });
      return state.runs.length;
    },
    finishRun: async (_client, runId, result) => {
      Object.assign(state.runs[runId - 1], result);
    },
    recordItem: async (_client, runId, item) => {
      state.items.push({ runId, ...item });
    },
    recentlyLoadedTickers: async () => new Set(recentlyLoaded),
    upsertCompanies: async (_client, companies) => {
      state.companies = companies.map((c) => c.ticker);
    },
    upsertPricesAndRecord: async (_client, runId, ticker, rows, item) => {
      let inserted = 0;
      let updated = 0;
      for (const row of rows) {
        const key = `${ticker}|${row.tradeDate}`;
        const existing = state.prices.get(key);
        if (!existing) inserted += 1;
        else if (JSON.stringify(existing) !== JSON.stringify(row)) updated += 1;
        state.prices.set(key, row);
      }
      state.items.push({ runId, ticker, ...item, inserted, updated });
      return { inserted, updated };
    },
    refreshTradingDays: async () => {
      state.tradingDaysRefreshed += 1;
    },
    readAllPrices: async () => [],
  };
  return store;
}
