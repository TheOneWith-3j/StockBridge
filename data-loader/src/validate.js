const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PRICE = /^\d+(\.\d+)?$/;
const VOLUME = /^\d+$/;
const MAX_PRICE = 1e8;

export function marketClock(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { today: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

function isRealDate(s) {
  if (typeof s !== 'string' || !DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

export function rowProblem(row) {
  if (!isRealDate(row.tradeDate)) return 'invalid date';
  const weekday = new Date(`${row.tradeDate}T00:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return 'date is a weekend';

  for (const field of ['open', 'high', 'low', 'close']) {
    const raw = row[field];
    if (typeof raw !== 'string' || !PRICE.test(raw)) return `${field} is not a number`;
    const n = Number(raw);
    if (!(n > 0)) return `${field} is zero or negative`;
    if (n >= MAX_PRICE) return `${field} is too large`;
  }
  if (typeof row.volume !== 'string' || !VOLUME.test(row.volume)) return 'volume is not a whole number';

  const [open, high, low, close] = [row.open, row.high, row.low, row.close].map(Number);
  if (high < low) return 'high is below low';
  if (high < open || high < close) return 'high is below open or close';
  if (low > open || low > close) return 'low is above open or close';
  return null;
}

export function validateSeries(rows, { now = new Date(), marketCloseHour = 17 } = {}) {
  const { today, hour } = marketClock(now);
  const valid = [];
  const rejected = [];
  const heldBack = [];
  const seen = new Set();

  for (const row of rows) {
    const problem = rowProblem(row);
    if (problem) {
      rejected.push({ tradeDate: row.tradeDate, reason: problem });
    } else if (seen.has(row.tradeDate)) {
      rejected.push({ tradeDate: row.tradeDate, reason: 'duplicate date' });
    } else if (row.tradeDate > today) {
      rejected.push({ tradeDate: row.tradeDate, reason: 'date is in the future' });
    } else if (row.tradeDate === today && hour < marketCloseHour) {
      heldBack.push(row.tradeDate);
    } else {
      seen.add(row.tradeDate);
      valid.push(row);
    }
  }

  valid.sort((a, b) => (a.tradeDate < b.tradeDate ? -1 : 1));
  return { valid, rejected, heldBack };
}

export function findSuspectJumps(sortedRows, threshold = 0.4) {
  const dates = [];
  for (let i = 1; i < sortedRows.length; i += 1) {
    const prev = Number(sortedRows[i - 1].close);
    const curr = Number(sortedRows[i].close);
    if (Math.abs(curr / prev - 1) > threshold) dates.push(sortedRows[i].tradeDate);
  }
  return dates;
}
