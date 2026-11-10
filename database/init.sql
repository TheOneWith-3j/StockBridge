-- ============================================================================
-- StockBridge Platform: PostgreSQL Database Schema Initialization
-- Architectural Alignment:
--   - ASR5: Least Privilege Separation (Writer vs. Reader roles)
--   - Performance Tactic: Composite indexing on (ticker, trade_date)
-- ============================================================================

-- Create Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------------------------------------------------------
-- 1. Companies Master Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS companies (
    ticker VARCHAR(10) PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    sector VARCHAR(100) NOT NULL,
    currency VARCHAR(10) DEFAULT 'USD',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- ----------------------------------------------------------------------------
-- 2. Daily Stock Prices Time-Series Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS daily_stock_prices (
    ticker VARCHAR(10) NOT NULL REFERENCES companies(ticker) ON DELETE CASCADE,
    trade_date DATE NOT NULL,
    open_price NUMERIC(12, 4) NOT NULL,
    high_price NUMERIC(12, 4) NOT NULL,
    low_price NUMERIC(12, 4) NOT NULL,
    close_price NUMERIC(12, 4) NOT NULL,
    volume BIGINT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_daily_stock_prices PRIMARY KEY (ticker, trade_date),
    CONSTRAINT chk_positive_prices CHECK (
        open_price > 0 AND high_price > 0 AND low_price > 0 AND close_price > 0 AND volume >= 0
    ),
    CONSTRAINT chk_price_spread CHECK (high_price >= low_price)
);

-- Indexes for sub-second time-series queries
CREATE INDEX IF NOT EXISTS idx_stock_prices_trade_date 
    ON daily_stock_prices (trade_date);

CREATE INDEX IF NOT EXISTS idx_stock_prices_ticker_date_desc 
    ON daily_stock_prices (ticker, trade_date DESC);

-- ----------------------------------------------------------------------------
-- 3. Role-Based Access Control (RBAC) - Architectural Tactic: Limit Access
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

-- Grant permissions to stock_writer (Full DML)
GRANT CONNECT ON DATABASE stockbridge_db TO stock_writer;
GRANT USAGE ON SCHEMA public TO stock_writer;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO stock_writer;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO stock_writer;

-- Grant permissions to stock_reader (Read-only SELECT)
GRANT CONNECT ON DATABASE stockbridge_db TO stock_reader;
GRANT USAGE ON SCHEMA public TO stock_reader;
GRANT SELECT ON companies TO stock_reader;
GRANT SELECT ON daily_stock_prices TO stock_reader;
