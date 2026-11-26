const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const DEFAULT_LIMIT = 5;
export const MIN_LIMIT = 5;
export const MAX_LIMIT = 20;

function isValidDate(value) {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

export function parseParams(query) {
  const { startDate, endDate, limit } = query;

  if (!startDate || !endDate) {
    return { error: 'Missing required query parameters: startDate, endDate (YYYY-MM-DD)' };
  }

  const start = String(startDate);
  const end = String(endDate);

  if (!isValidDate(start) || !isValidDate(end)) {
    return { error: 'Invalid date. Expected a real calendar date in YYYY-MM-DD format' };
  }

  if (end < start) {
    return { error: `endDate (${end}) cannot be before startDate (${start})` };
  }

  let n = DEFAULT_LIMIT;
  if (limit !== undefined && limit !== '') {
    n = Number(limit);
    if (!Number.isInteger(n) || n < MIN_LIMIT || n > MAX_LIMIT) {
      return { error: `limit must be a whole number between ${MIN_LIMIT} and ${MAX_LIMIT}` };
    }
  }

  return { startDate: start, endDate: end, limit: n };
}

export function checkRange(params, range) {
  const { firstDay, lastDay, startDay, endDay } = range;

  if (!firstDay || !lastDay) {
    return 'No price data has been loaded yet';
  }

  if (params.startDate < firstDay || params.endDate > lastDay) {
    return `Dates are outside the stored data range. Pick dates between ${firstDay} and ${lastDay}`;
  }

  if (startDay === endDay) {
    return `Both dates fall on the same trading day (${startDay}). Pick a range that covers at least two trading days`;
  }

  return null;
}

export function rankMovers(rows, limit) {
  const ranked = [];
  const excluded = [];

  for (const row of rows) {
    if (row.start_price === null || row.end_price === null) {
      excluded.push(row.ticker);
      continue;
    }
    ranked.push({
      ticker: row.ticker,
      name: row.name,
      startPrice: Number(row.start_price),
      endPrice: Number(row.end_price),
      percentChange: Number(row.pct_change),
    });
  }

  const withRank = (list) => list.map((item, i) => ({ rank: i + 1, ...item }));

  const gainers = ranked
    .filter((r) => r.percentChange > 0)
    .sort((a, b) => b.percentChange - a.percentChange || a.ticker.localeCompare(b.ticker))
    .slice(0, limit);
  const losers = ranked
    .filter((r) => r.percentChange < 0)
    .sort((a, b) => a.percentChange - b.percentChange || a.ticker.localeCompare(b.ticker))
    .slice(0, limit);

  return {
    tickersCompared: ranked.length,
    gainers: withRank(gainers),
    losers: withRank(losers),
    excluded,
  };
}
