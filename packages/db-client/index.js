import pg from 'pg';

const { Pool, types } = pg;

// Keep DATE columns as 'YYYY-MM-DD' strings. The default parser builds a
// local-midnight Date, which serializes to the previous day east of UTC.
const DATE_OID = 1082;
types.setTypeParser(DATE_OID, (value) => value);

const ssl =
  process.env.DB_SSL === 'true'
    ? {
        rejectUnauthorized: true,
        ca: process.env.DB_CA_CERT || undefined,
      }
    : undefined;

const pool = new Pool({
  host: process.env.DB_HOST ?? 'localhost',
  port: Number(process.env.DB_PORT ?? 5432),
  database: process.env.DB_NAME ?? 'stockbridge_db',
  user: process.env.DB_USER_RO ?? 'stock_reader',
  password: process.env.DB_PASSWORD_RO ?? 'reader_secure_pass_2026',
  ssl,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 3_000,
});

pool.on('error', (err) => {
  console.error('Unexpected database pool error:', err.message);
});

export async function query(sql, values = []) {
  const start = Date.now();
  const result = await pool.query(sql, values);
  return {
    rows: result.rows,
    rowCount: result.rowCount,
    durationMs: Date.now() - start,
  };
}

export { pool };
