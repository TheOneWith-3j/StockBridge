export const TICKERS = [
  { ticker: "AAPL", name: "Apple Inc.", sector: "Technology" },
  { ticker: "MSFT", name: "Microsoft Corporation", sector: "Technology" },
  { ticker: "NVDA", name: "NVIDIA Corporation", sector: "Technology" },
  {
    ticker: "GOOGL",
    name: "Alphabet Inc. (Class A)",
    sector: "Communication Services",
  },
  {
    ticker: "META",
    name: "Meta Platforms, Inc.",
    sector: "Communication Services",
  },
  {
    ticker: "DIS",
    name: "The Walt Disney Company",
    sector: "Communication Services",
  },
  {
    ticker: "AMZN",
    name: "Amazon.com, Inc.",
    sector: "Consumer Discretionary",
  },
  { ticker: "TSLA", name: "Tesla, Inc.", sector: "Consumer Discretionary" },
  { ticker: "WMT", name: "Walmart Inc.", sector: "Consumer Staples" },
  { ticker: "KO", name: "The Coca-Cola Company", sector: "Consumer Staples" },
  {
    ticker: "PG",
    name: "The Procter & Gamble Company",
    sector: "Consumer Staples",
  },
  { ticker: "JPM", name: "JPMorgan Chase & Co.", sector: "Financials" },
  { ticker: "BAC", name: "Bank of America Corporation", sector: "Financials" },
  { ticker: "V", name: "Visa Inc.", sector: "Financials" },
  { ticker: "JNJ", name: "Johnson & Johnson", sector: "Health Care" },
  {
    ticker: "UNH",
    name: "UnitedHealth Group Incorporated",
    sector: "Health Care",
  },
  { ticker: "PFE", name: "Pfizer Inc.", sector: "Health Care" },
  { ticker: "XOM", name: "Exxon Mobil Corporation", sector: "Energy" },
  { ticker: "CVX", name: "Chevron Corporation", sector: "Energy" },
  { ticker: "BA", name: "The Boeing Company", sector: "Industrials" },
];

export function selectTickerSymbols(requestedTickers) {
  if (requestedTickers === undefined) {
    return TICKERS.map(({ ticker }) => ticker);
  }
  if (!Array.isArray(requestedTickers) || requestedTickers.length === 0) {
    throw new Error("Select at least one configured ticker.");
  }

  const known = new Set(TICKERS.map(({ ticker }) => ticker));
  const selected = new Set();
  for (const ticker of requestedTickers) {
    if (typeof ticker !== "string" || !known.has(ticker)) {
      throw new Error(`Unknown ticker "${ticker}".`);
    }
    if (selected.has(ticker)) {
      throw new Error(`Duplicate ticker "${ticker}".`);
    }
    selected.add(ticker);
  }

  return TICKERS.filter(({ ticker }) => selected.has(ticker)).map(
    ({ ticker }) => ticker,
  );
}
