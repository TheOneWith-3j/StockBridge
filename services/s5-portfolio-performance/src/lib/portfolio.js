const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TICKER_REGEX = /^[A-Z]{1,10}$/;
export const MIN_DAYS_TO_ANNUALIZE = 30;

function isValidCalendarDate(dateStr) {
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Parse and validate portfolio query parameters.
 * Format: holdings=AAPL:40,MSFT:30,GOOGL:30 (weight optional; defaults to equal weight).
 */
export function parsePortfolioParams(queryParams) {
  const { holdings, startDate, endDate, investment } = queryParams || {};

  if (!holdings || !startDate || !endDate) {
    return {
      error: 'Missing required query parameters: holdings, startDate, endDate (YYYY-MM-DD)',
    };
  }

  const parts = String(holdings)
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return { error: 'Please specify at least 1 stock holding (e.g., AAPL:50,MSFT:50)' };
  }

  if (parts.length > 15) {
    return { error: 'Portfolio supports at most 15 holdings at once' };
  }

  const seen = new Set();
  const parsedHoldings = [];

  for (const part of parts) {
    const [rawTicker, rawWeight] = part.split(':');
    const ticker = String(rawTicker || '').trim().toUpperCase();

    if (!TICKER_REGEX.test(ticker)) {
      return { error: `Invalid ticker symbol format: ${ticker || part}` };
    }

    if (seen.has(ticker)) {
      return { error: `Duplicate ticker in portfolio holdings: ${ticker}` };
    }
    seen.add(ticker);

    let weight = 1;
    if (rawWeight !== undefined && rawWeight.trim() !== '') {
      weight = Number(rawWeight.trim());
      if (!Number.isFinite(weight) || weight <= 0) {
        return { error: `Weight for ${ticker} must be a positive number` };
      }
    }

    parsedHoldings.push({ ticker, weight });
  }

  const cleanStart = String(startDate).trim();
  const cleanEnd = String(endDate).trim();

  if (!isValidCalendarDate(cleanStart) || !isValidCalendarDate(cleanEnd)) {
    return { error: 'Invalid date format. Expected valid YYYY-MM-DD' };
  }

  if (cleanStart > cleanEnd) {
    return { error: 'startDate cannot be after endDate' };
  }

  let initialInvestment = 10000;
  if (investment !== undefined && String(investment).trim() !== '') {
    const parsedInv = Number(String(investment).trim());
    if (!Number.isFinite(parsedInv) || parsedInv <= 0) {
      return { error: 'Initial investment must be a positive number' };
    }
    initialInvestment = parsedInv;
  }

  return {
    holdings: parsedHoldings,
    startDate: cleanStart,
    endDate: cleanEnd,
    investment: Number(initialInvestment.toFixed(2)),
  };
}

/**
 * Compute portfolio allocation returns and summary metrics.
 */
export function computePortfolioPerformance(validHoldings, initialInvestment) {
  const totalWeight = validHoldings.reduce((acc, h) => acc + h.weight, 0);

  let finalValue = 0;
  let minDays = Infinity;
  let maxDays = 0;

  const breakdown = validHoldings.map((h) => {
    const normalizedPct = (h.weight / totalWeight) * 100;
    const allocatedAmount = initialInvestment * (normalizedPct / 100);
    const first = h.rows[0];
    const last = h.rows[h.rows.length - 1];

    const buyPrice = Number(first.open_price || first.close_price);
    const sellPrice = Number(last.close_price);
    const shares = allocatedAmount / buyPrice;
    const holdingFinalValue = shares * sellPrice;
    const netProfit = holdingFinalValue - allocatedAmount;
    const returnPct = buyPrice > 0 ? ((sellPrice - buyPrice) / buyPrice) * 100 : 0;

    finalValue += holdingFinalValue;

    const startDay = new Date(first.trade_date);
    const endDay = new Date(last.trade_date);
    const days = Math.max(1, Math.ceil(Math.abs(endDay.getTime() - startDay.getTime()) / (1000 * 60 * 60 * 24)));
    if (days < minDays) minDays = days;
    if (days > maxDays) maxDays = days;

    return {
      ticker: h.company.ticker,
      name: h.company.name,
      sector: h.company.sector,
      weightPct: Number(normalizedPct.toFixed(2)),
      allocatedAmount: Number(allocatedAmount.toFixed(2)),
      shares: Number(shares.toFixed(4)),
      buyPrice: Number(buyPrice.toFixed(4)),
      sellPrice: Number(sellPrice.toFixed(4)),
      finalValue: Number(holdingFinalValue.toFixed(2)),
      netProfit: Number(netProfit.toFixed(2)),
      returnPct: Number(returnPct.toFixed(2)),
      tradingDays: h.rows.length,
    };
  });

  const sortedByReturn = [...breakdown].sort((a, b) => b.returnPct - a.returnPct);
  const netProfit = finalValue - initialInvestment;
  const totalReturnPct = initialInvestment > 0 ? (netProfit / initialInvestment) * 100 : 0;
  const holdingDays = maxDays || 1;
  // Compounding a few days of movement to a full year gives meaningless
  // figures, so the annual rate is only reported for longer holdings.
  const annualizedReturnPct =
    holdingDays >= MIN_DAYS_TO_ANNUALIZE && initialInvestment > 0 && finalValue > 0
      ? (Math.pow(finalValue / initialInvestment, 365 / holdingDays) - 1) * 100
      : null;

  return {
    summary: {
      initialInvestment: Number(initialInvestment.toFixed(2)),
      finalValue: Number(finalValue.toFixed(2)),
      netProfit: Number(netProfit.toFixed(2)),
      totalReturnPct: Number(totalReturnPct.toFixed(2)),
      annualizedReturnPct: annualizedReturnPct === null ? null : Number(annualizedReturnPct.toFixed(2)),
      holdingDays,
      holdingsCount: breakdown.length,
    },
    bestHolding: sortedByReturn[0],
    worstHolding: sortedByReturn[sortedByReturn.length - 1],
    breakdown,
  };
}
