-- ============================================================================
-- StockBridge Platform: PostgreSQL Database Schema Initialization
-- Architectural Alignment:
--   - ASR5: Least Privilege Separation (Writer vs. Reader roles)
--   - Performance Tactic: Composite indexing on (ticker, trade_date)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Companies Master Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS companies (
    ticker VARCHAR(10) PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    sector VARCHAR(100) NOT NULL,
    currency VARCHAR(10) DEFAULT 'USD',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_ticker_uppercase CHECK (ticker = upper(ticker))
);

-- ----------------------------------------------------------------------------
-- 2. Daily Stock Prices Time-Series Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS daily_stock_prices (
    ticker VARCHAR(10) NOT NULL REFERENCES companies(ticker),
    trade_date DATE NOT NULL,
    open_price NUMERIC(12, 4) NOT NULL,
    high_price NUMERIC(12, 4) NOT NULL,
    low_price NUMERIC(12, 4) NOT NULL,
    close_price NUMERIC(12, 4) NOT NULL,
    volume BIGINT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_daily_stock_prices PRIMARY KEY (ticker, trade_date),
    CONSTRAINT chk_positive_prices CHECK (
        open_price > 0 AND high_price > 0 AND low_price > 0 AND close_price > 0 AND volume >= 0
    ),
    CONSTRAINT chk_price_spread CHECK (high_price >= low_price),
    CONSTRAINT chk_price_bracket CHECK (
        high_price >= open_price AND high_price >= close_price
        AND low_price <= open_price AND low_price <= close_price
    )
);

-- Index for all-tickers-on-one-date queries
CREATE INDEX IF NOT EXISTS idx_stock_prices_date_ticker
    ON daily_stock_prices (trade_date, ticker);

-- ----------------------------------------------------------------------------
-- 3. Trading Day Calendar
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trading_days (
    trade_date DATE PRIMARY KEY,
    ticker_count INTEGER NOT NULL CHECK (ticker_count > 0)
);

-- ----------------------------------------------------------------------------
-- 4. Data Loader Run Log
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS load_runs (
    id BIGSERIAL PRIMARY KEY,
    source VARCHAR(30) NOT NULL,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) NOT NULL DEFAULT 'running',
    api_calls INTEGER NOT NULL DEFAULT 0,
    rows_inserted INTEGER NOT NULL DEFAULT 0,
    rows_updated INTEGER NOT NULL DEFAULT 0,
    rows_rejected INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    CONSTRAINT chk_load_run_status CHECK (status IN ('running', 'success', 'partial', 'failed'))
);

CREATE TABLE IF NOT EXISTS load_run_items (
    run_id BIGINT NOT NULL REFERENCES load_runs(id),
    ticker VARCHAR(10) NOT NULL,
    status VARCHAR(20) NOT NULL,
    rows_inserted INTEGER NOT NULL DEFAULT 0,
    rows_updated INTEGER NOT NULL DEFAULT 0,
    rows_rejected INTEGER NOT NULL DEFAULT 0,
    message TEXT,
    CONSTRAINT pk_load_run_items PRIMARY KEY (run_id, ticker),
    CONSTRAINT chk_load_item_status CHECK (
        status IN ('success', 'skipped', 'invalid_symbol', 'rate_limited', 'failed')
    )
);

-- ----------------------------------------------------------------------------
-- 5. Role-Based Access Control (RBAC) - Architectural Tactic: Limit Access
--    Passwords below are for local Docker only.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    -- Writer Role (Used exclusively by Data Loader)
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'stock_writer') THEN
        CREATE ROLE stock_writer WITH LOGIN PASSWORD 'writer_secure_pass_2026';
    END IF;

    -- Reader Role (Used exclusively by Microservices S1-S7)
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'stock_reader') THEN
        CREATE ROLE stock_reader WITH LOGIN PASSWORD 'reader_secure_pass_2026';
    END IF;
END
$$;

-- Grant permissions to stock_writer (no DELETE)
GRANT CONNECT ON DATABASE stockbridge_db TO stock_writer;
GRANT USAGE ON SCHEMA public TO stock_writer;
GRANT SELECT, INSERT, UPDATE
    ON companies, daily_stock_prices, trading_days, load_runs, load_run_items
    TO stock_writer;
GRANT USAGE, SELECT ON SEQUENCE load_runs_id_seq TO stock_writer;

-- Grant permissions to stock_reader (Read-only SELECT)
GRANT CONNECT ON DATABASE stockbridge_db TO stock_reader;
GRANT USAGE ON SCHEMA public TO stock_reader;
GRANT SELECT
    ON companies, daily_stock_prices, trading_days, load_runs, load_run_items
    TO stock_reader;
ALTER ROLE stock_reader SET default_transaction_read_only = on;
ALTER ROLE stock_reader SET statement_timeout = '3s';
