import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const LOADER_ROOT = resolve(here, '..');
export const REPO_ROOT = resolve(LOADER_ROOT, '..');

function loadDotEnv() {
  try {
    process.loadEnvFile(resolve(REPO_ROOT, '.env'));
  } catch {}
}

function intFromEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a non-negative number, got "${raw}"`);
  return n;
}

export function loadTickers(path = resolve(LOADER_ROOT, 'config', 'tickers.json')) {
  const list = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(list) || list.length === 0) throw new Error('tickers.json must be a non-empty array');

  const seen = new Set();
  for (const c of list) {
    if (!c.ticker || !c.name || !c.sector) {
      throw new Error(`tickers.json entry needs ticker, name and sector: ${JSON.stringify(c)}`);
    }
    if (!/^[A-Z][A-Z.\-]{0,9}$/.test(c.ticker)) throw new Error(`Bad ticker "${c.ticker}" (uppercase, max 10 chars)`);
    if (seen.has(c.ticker)) throw new Error(`Duplicate ticker "${c.ticker}" in tickers.json`);
    seen.add(c.ticker);
  }
  return list;
}

export function selectTickers(availableTickers, requestedTickers) {
  if (requestedTickers === undefined) return availableTickers;
  if (!Array.isArray(requestedTickers) || requestedTickers.length === 0) {
    throw new Error('Select at least one configured ticker');
  }

  const bySymbol = new Map(availableTickers.map((item) => [item.ticker, item]));
  const seen = new Set();
  for (const ticker of requestedTickers) {
    if (typeof ticker !== 'string' || !bySymbol.has(ticker)) {
      throw new Error(`Unknown ticker "${ticker}"`);
    }
    if (seen.has(ticker)) throw new Error(`Duplicate ticker "${ticker}"`);
    seen.add(ticker);
  }
  return availableTickers.filter(({ ticker }) => seen.has(ticker));
}

export function loadConfig({ requireApiKey = true, selectedTickers } = {}) {
  loadDotEnv();

  const missing = ['DB_USER_RW', 'DB_PASSWORD_RW'].filter((k) => !process.env[k]);
  if (requireApiKey && !process.env.ALPHA_VANTAGE_API_KEY) missing.push('ALPHA_VANTAGE_API_KEY');
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')} (see .env.example)`);
  }

  const availableTickers = loadTickers();
  const tickers = selectTickers(availableTickers, selectedTickers);
  const dailyLimit = intFromEnv('AV_DAILY_REQUEST_LIMIT', 25);
  if (tickers.length > dailyLimit) {
    throw new Error(`${tickers.length} tickers exceed the daily request limit of ${dailyLimit}`);
  }

  return {
    apiKey: process.env.ALPHA_VANTAGE_API_KEY,
    outputSize: process.env.AV_OUTPUT_SIZE ?? 'compact',
    dailyLimit,
    requestDelayMs: intFromEnv('AV_REQUEST_DELAY_MS', 15_000),
    maxRetries: intFromEnv('AV_MAX_RETRIES', 3),
    skipIfLoadedWithinHours: intFromEnv('SKIP_IF_LOADED_WITHIN_HOURS', 12),
    logLevel: process.env.LOG_LEVEL ?? 'info',
    seedFile: resolve(REPO_ROOT, 'database', 'seed', 'daily_stock_prices.csv'),
    availableTickers,
    tickers,
    db: {
      host: process.env.DB_HOST ?? 'localhost',
      port: Number(process.env.DB_PORT ?? 5432),
      database: process.env.DB_NAME ?? 'stockbridge_db',
      user: process.env.DB_USER_RW,
      password: process.env.DB_PASSWORD_RW,
      ssl:
        process.env.DB_SSL === 'true'
          ? { rejectUnauthorized: true, ca: process.env.DB_CA_CERT || undefined }
          : undefined,
    },
  };
}
