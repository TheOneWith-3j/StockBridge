import { Link } from "react-router-dom";
import { useServiceViewController } from "./ServiceViewController";
import type { Mover } from "./ServiceViewController";
import styles from "../../styles/ServiceView.module.css";

// same list as data-loader/config/tickers.json
const DEFAULT_TICKERS = [
  "AAPL", "MSFT", "NVDA", "GOOGL", "META", "DIS", "AMZN", "TSLA", "WMT", "KO",
  "PG", "JPM", "BAC", "V", "JNJ", "UNH", "PFE", "XOM", "CVX", "BA"
];

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", 
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

function formatDate(dateInput: string): string {
  if (!dateInput) return "";
  const clean = dateInput.includes("T") ? dateInput.split("T")[0] : dateInput;
  const parts = clean.split("-");
  if (parts.length === 3) {
    const year = parts[0];
    const monthIdx = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${MONTH_NAMES[monthIdx]} ${day}, ${year}`;
    }
  }
  return clean;
}

function MoversTable({ title, movers }: { title: string; movers: Mover[] }) {
  return (
    <div>
      <h3 className={styles.sectionHeading}>{title}</h3>
      {movers.length === 0 ? (
        <p>None in this period.</p>
      ) : (
        <div className={styles.tableWrapper}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>#</th>
                <th>Ticker</th>
                <th>Company</th>
                <th>Start Price</th>
                <th>End Price</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {movers.map((m) => (
                <tr key={m.ticker}>
                  <td>{m.rank}</td>
                  <td><strong>{m.ticker}</strong></td>
                  <td>{m.name}</td>
                  <td>${m.startPrice.toFixed(2)}</td>
                  <td>${m.endPrice.toFixed(2)}</td>
                  <td style={{ color: m.percentChange >= 0 ? "#16a34a" : "#dc2626" }}>
                    {m.percentChange >= 0 ? "+" : ""}{m.percentChange.toFixed(2)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ServiceViewPage() {
  const {
    serviceId,
    isUnavailable,
    isRegistryLoading,
    serviceName,
    serviceDesc,
    isRoi,
    isCompare,
    isPriceAlert,
    isPortfolio,
    isTopMovers,
    isMovingAvg,
    ticker,
    setTicker,
    compareTickers,
    setCompareTickers,
    holdingsInput,
    setHoldingsInput,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    investment,
    setInvestment,
    targetPrice,
    setTargetPrice,
    alertCondition,
    setAlertCondition,
    limit,
    setLimit,
    loading,
    error,
    s1Result,
    s2Result,
    s3Result,
    s4Result,
    s5Result,
    s6Result,
    s7Result,
    executeAnalysis,
  } = useServiceViewController();

  const selectedTickerSet = new Set(
    compareTickers
      .split(",")
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean)
  );

  function toggleCompareTicker(sym: string) {
    const next = new Set(selectedTickerSet);
    if (next.has(sym)) {
      next.delete(sym);
    } else {
      next.add(sym);
    }
    setCompareTickers(Array.from(next).join(","));
  }

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <Link to="/services" className={styles.backLink}>
          ← Back to Service Catalog
        </Link>
        <div className={styles.titleRow}>
          <div>
            <h1 className={styles.title}>{serviceName}</h1>
            <p className={styles.lede}>{serviceDesc}</p>
          </div>
          <span className={styles.serviceIdBadge}>{serviceId}</span>
        </div>
      </header>

      {isUnavailable && (
        <div className={styles.errorBox} role="alert">
          <strong>{serviceId} is not registered right now.</strong> It was shut down or stopped sending
          heartbeats, so the registry no longer lists it and it cannot be called. This page updates
          automatically if the service registers again. <Link to="/services">Back to the catalog</Link>
        </div>
      )}

      <div className={styles.content}>
        <div className={styles.cardPanel}>
          <h2 className={styles.sectionHeading}>Configure Analysis Parameters</h2>

          <div className={styles.formGrid}>
            {!isTopMovers && !isCompare && !isPortfolio && (
              <div className={styles.field}>
                <label htmlFor="ticker-select">Ticker Symbol</label>
                <select 
                  id="ticker-select" 
                  value={ticker} 
                  onChange={(e) => setTicker(e.target.value)}
                >
                  {DEFAULT_TICKERS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            )}

            {isPortfolio && (
              <div className={styles.field} style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="portfolio-holdings">Portfolio Holdings (TICKER:WEIGHT, comma-separated)</label>
                <input
                  id="portfolio-holdings"
                  type="text"
                  value={holdingsInput}
                  onChange={(e) => setHoldingsInput(e.target.value)}
                  placeholder="AAPL:40,MSFT:35,GOOGL:25"
                />
              </div>
            )}

            {isCompare && (
              <div className={styles.field} style={{ gridColumn: "1 / -1" }}>
                <label htmlFor="compare-tickers">Companies to Compare (comma-separated, 2-10 tickers)</label>
                <input
                  id="compare-tickers"
                  type="text"
                  value={compareTickers}
                  onChange={(e) => setCompareTickers(e.target.value)}
                  placeholder="AAPL,MSFT,GOOGL"
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginTop: "0.45rem" }}>
                  {DEFAULT_TICKERS.map((t) => {
                    const active = selectedTickerSet.has(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => toggleCompareTicker(t)}
                        style={{
                          padding: "0.25rem 0.6rem",
                          fontSize: "0.8rem",
                          borderRadius: "999px",
                          border: active ? "1px solid #1d4ed8" : "1px solid #cbd5e1",
                          background: active ? "#dbeafe" : "#f8fafc",
                          color: active ? "#1e3a8a" : "#334155",
                          fontWeight: active ? 600 : 400,
                          cursor: "pointer",
                        }}
                      >
                        {active ? `✓ ${t}` : `+ ${t}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className={styles.field}>
              <label htmlFor="start-date">Start Date</label>
              <input 
                id="start-date" 
                type="date" 
                value={startDate} 
                onChange={(e) => setStartDate(e.target.value)} 
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="end-date">End Date</label>
              <input 
                id="end-date" 
                type="date" 
                value={endDate} 
                onChange={(e) => setEndDate(e.target.value)} 
              />
            </div>

            {(isRoi || isPortfolio) && (
              <div className={styles.field}>
                <label htmlFor="investment-amount">Initial Investment ($)</label>
                <input 
                  id="investment-amount" 
                  type="number" 
                  value={investment} 
                  onChange={(e) => setInvestment(e.target.value)} 
                  min="1"
                  step="100"
                />
              </div>
            )}

            {isPriceAlert && (
              <>
                <div className={styles.field}>
                  <label htmlFor="target-price">Target Price ($)</label>
                  <input
                    id="target-price"
                    type="number"
                    value={targetPrice}
                    onChange={(e) => setTargetPrice(e.target.value)}
                    min="0.01"
                    step="1"
                  />
                </div>
                <div className={styles.field}>
                  <label htmlFor="alert-condition">Trigger Condition</label>
                  <select
                    id="alert-condition"
                    value={alertCondition}
                    onChange={(e) => setAlertCondition(e.target.value as "above" | "below")}
                  >
                    <option value="above">Price Reached or Above (≥)</option>
                    <option value="below">Price Reached or Below (≤)</option>
                  </select>
                </div>
              </>
            )}

            {isTopMovers && (
              <div className={styles.field}>
                <label htmlFor="movers-limit">Results per list (5-20)</label>
                <input 
                  id="movers-limit" 
                  type="number" 
                  value={limit} 
                  onChange={(e) => setLimit(e.target.value)} 
                  min="5"
                  max="20"
                  step="1"
                />
              </div>
            )}
          </div>

          <button 
            type="button"
            className={styles.runButton} 
            onClick={executeAnalysis} 
            disabled={loading || isUnavailable || isRegistryLoading}
          >
            {loading ? "Computing Analytics..." : isPortfolio ? "Evaluate Portfolio" : isPriceAlert ? "Check Price Alerts" : isMovingAvg ? "Compute Moving Averages" : isCompare ? "Compare Companies" : isTopMovers ? "Find Top Movers" : isRoi ? "Calculate ROI & Yield" : "Retrieve Stock Prices"}
          </button>

          {error && <div className={styles.errorBox}>{error}</div>}

          {/* S5 Portfolio Performance Output */}
          {s5Result && (
            <section className={styles.resultsArea}>
              <h2 className={styles.sectionHeading}>Portfolio Performance Summary</h2>

              <div className={styles.metaBar}>
                <span>Holdings: <strong>{s5Result.summary.holdingsCount}</strong></span>
                <span>Period: <strong>{s5Result.summary.holdingDays} calendar days</strong></span>
                <span>Latency: <span className={styles.badge}>{s5Result.queryDurationMs} ms</span></span>
                {s5Result.cached && <span className={styles.badge} style={{ background: "#def7ec", color: "#03543f" }}>Cached (RAM)</span>}
              </div>

              <div className={styles.metricGrid}>
                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Portfolio Return</p>
                  <p className={styles.metricValue} style={{ color: s5Result.summary.totalReturnPct >= 0 ? "#16a34a" : "#dc2626" }}>
                    {s5Result.summary.totalReturnPct >= 0 ? "+" : ""}{s5Result.summary.totalReturnPct}%
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Net Profit / Loss</p>
                  <p className={styles.metricValue} style={{ color: s5Result.summary.netProfit >= 0 ? "#16a34a" : "#dc2626" }}>
                    {s5Result.summary.netProfit >= 0 ? "+" : ""}${s5Result.summary.netProfit.toLocaleString()}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Final Value</p>
                  <p className={styles.metricValue} style={{ color: "#1e293b" }}>
                    ${s5Result.summary.finalValue.toLocaleString()}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Annualized Yield</p>
                  <p className={styles.metricValue} style={{ color: "#0284c7" }}>
                    {s5Result.summary.annualizedReturnPct === null ? "n/a (under 30 days)" : `${s5Result.summary.annualizedReturnPct}% / yr`}
                  </p>
                </div>
              </div>

              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Ticker</th>
                      <th>Company</th>
                      <th>Weight</th>
                      <th>Allocated</th>
                      <th>Shares</th>
                      <th>Buy</th>
                      <th>Sell</th>
                      <th>Final Value</th>
                      <th>Return %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s5Result.breakdown.map((b) => (
                      <tr key={b.ticker}>
                        <td><strong>{b.ticker}</strong></td>
                        <td>{b.name}</td>
                        <td>{b.weightPct}%</td>
                        <td>${b.allocatedAmount.toLocaleString()}</td>
                        <td>{b.shares.toFixed(2)}</td>
                        <td>${b.buyPrice.toFixed(2)}</td>
                        <td>${b.sellPrice.toFixed(2)}</td>
                        <td>${b.finalValue.toLocaleString()}</td>
                        <td style={{ color: b.returnPct >= 0 ? "#16a34a" : "#dc2626", fontWeight: 600 }}>
                          {b.returnPct >= 0 ? "+" : ""}{b.returnPct.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {s5Result.excluded.length > 0 && (
                <div className={styles.summaryBox}>
                  Excluded: {s5Result.excluded.map((e) => `${e.ticker} (${e.reason})`).join(", ")}
                </div>
              )}
            </section>
          )}

          {/* S4 Stock Price Alert Output */}
          {s4Result && (
            <section className={styles.resultsArea}>
              <h2 className={styles.sectionHeading}>Historical Price Target Evaluation</h2>

              <div className={styles.metaBar}>
                <span><strong>{s4Result.company.name}</strong> ({s4Result.company.sector})</span>
                <span>Evaluated: <strong>{s4Result.tradingDaysEvaluated} trading days</strong></span>
                <span>Latency: <span className={styles.badge}>{s4Result.queryDurationMs} ms</span></span>
                {s4Result.cached && <span className={styles.badge} style={{ background: "#def7ec", color: "#03543f" }}>Cached (RAM)</span>}
              </div>

              <div className={styles.metricGrid}>
                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Alert Status</p>
                  <p className={styles.metricValue} style={{ color: s4Result.triggered ? "#16a34a" : "#64748b" }}>
                    {s4Result.triggered ? `Triggered (${s4Result.hitCount}x)` : "Not Reached"}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>First Triggered</p>
                  <p className={styles.metricValue} style={{ color: "#1e293b", fontSize: "1.1rem" }}>
                    {s4Result.firstTriggeredDate ? formatDate(s4Result.firstTriggeredDate) : "—"}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Period High</p>
                  <p className={styles.metricValue} style={{ color: "#0284c7" }}>
                    {s4Result.periodHigh !== null ? `$${s4Result.periodHigh.toFixed(2)}` : "—"}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Period Low</p>
                  <p className={styles.metricValue} style={{ color: "#7c3aed" }}>
                    {s4Result.periodLow !== null ? `$${s4Result.periodLow.toFixed(2)}` : "—"}
                  </p>
                </div>
              </div>

              {s4Result.hits.length > 0 ? (
                <div className={styles.tableWrapper}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Matched ({s4Result.alertConfig.condition === "above" ? "High" : "Low"})</th>
                        <th>Open</th>
                        <th>High</th>
                        <th>Low</th>
                        <th>Close</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s4Result.hits.map((h) => (
                        <tr key={h.trade_date}>
                          <td>{formatDate(h.trade_date)}</td>
                          <td><strong>${h.matchedPrice.toFixed(2)}</strong></td>
                          <td>${h.open_price.toFixed(2)}</td>
                          <td>${h.high_price.toFixed(2)}</td>
                          <td>${h.low_price.toFixed(2)}</td>
                          <td>${h.close_price.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className={styles.summaryBox}>
                  {s4Result.company.ticker} never traded {s4Result.alertConfig.condition} ${s4Result.alertConfig.targetPrice.toFixed(2)} between {formatDate(s4Result.alertConfig.startDate)} and {formatDate(s4Result.alertConfig.endDate)}.
                </div>
              )}
            </section>
          )}

          {/* S7 Moving Average Output */}
          {s7Result && (
            <section className={styles.resultsArea}>
              <h2 className={styles.sectionHeading}>Moving Average & Trend Analysis</h2>

              <div className={styles.metaBar}>
                <span><strong>{s7Result.company.name}</strong> ({s7Result.company.sector})</span>
                <span>As Of: <strong>{formatDate(s7Result.asOfDate)}</strong></span>
                <span>Latency: <span className={styles.badge}>{s7Result.queryDurationMs} ms</span></span>
                {s7Result.cached && <span className={styles.badge} style={{ background: "#def7ec", color: "#03543f" }}>Cached (RAM)</span>}
              </div>

              <div className={styles.metricGrid}>
                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Trend Signal</p>
                  <p className={styles.metricValue} style={{ color: s7Result.trend === "Uptrend" ? "#16a34a" : s7Result.trend === "Downtrend" ? "#dc2626" : "#0284c7", fontSize: "1.1rem" }}>
                    {s7Result.trend}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Latest Close</p>
                  <p className={styles.metricValue} style={{ color: "#1e293b" }}>
                    ${s7Result.latestClose.toFixed(2)}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>20-Day SMA</p>
                  <p className={styles.metricValue} style={{ color: "#0284c7" }}>
                    {s7Result.sma20 !== null ? `$${s7Result.sma20.toFixed(2)}` : "N/A (<20d)"}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>50-Day SMA</p>
                  <p className={styles.metricValue} style={{ color: "#7c3aed" }}>
                    {s7Result.sma50 !== null ? `$${s7Result.sma50.toFixed(2)}` : "N/A (<50d)"}
                  </p>
                </div>
              </div>

              {s7Result.notice && <div className={styles.summaryBox}>{s7Result.notice}</div>}

              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Close Price</th>
                      <th>20-Day SMA</th>
                      <th>50-Day SMA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s7Result.series.map((pt) => (
                      <tr key={pt.trade_date}>
                        <td>{formatDate(pt.trade_date)}</td>
                        <td>${pt.close.toFixed(2)}</td>
                        <td>{pt.sma20 !== null ? `$${pt.sma20.toFixed(2)}` : "—"}</td>
                        <td>{pt.sma50 !== null ? `$${pt.sma50.toFixed(2)}` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* S3 Company Comparison Output */}
          {s3Result && (
            <section className={styles.resultsArea}>
              <h2 className={styles.sectionHeading}>Company Performance Comparison</h2>

              <div className={styles.metaBar}>
                <span>Window: <strong>{formatDate(s3Result.requestedRange.startDate)}</strong> to <strong>{formatDate(s3Result.requestedRange.endDate)}</strong></span>
                <span>Companies Compared: <strong>{s3Result.count}</strong></span>
                <span>Latency: <span className={styles.badge}>{s3Result.queryDurationMs} ms</span></span>
                {s3Result.cached && <span className={styles.badge} style={{ background: "#def7ec", color: "#03543f" }}>Cached (RAM)</span>}
              </div>

              <div className={styles.metricGrid}>
                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Best Performer</p>
                  <p className={styles.metricValue} style={{ color: "#16a34a" }}>
                    {s3Result.bestPerformer.ticker} ({s3Result.bestPerformer.percentChange >= 0 ? "+" : ""}{s3Result.bestPerformer.percentChange}%)
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Worst Performer</p>
                  <p className={styles.metricValue} style={{ color: s3Result.worstPerformer.percentChange >= 0 ? "#16a34a" : "#dc2626" }}>
                    {s3Result.worstPerformer.ticker} ({s3Result.worstPerformer.percentChange >= 0 ? "+" : ""}{s3Result.worstPerformer.percentChange}%)
                  </p>
                </div>
              </div>

              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Ticker</th>
                      <th>Company</th>
                      <th>Sector</th>
                      <th>Start Close</th>
                      <th>End Close</th>
                      <th>Return %</th>
                      <th>Period Low</th>
                      <th>Period High</th>
                      <th>Avg Close</th>
                      <th>Days</th>
                      <th>Missing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s3Result.comparisons.map((c) => (
                      <tr key={c.ticker}>
                        <td>{c.rank}</td>
                        <td><strong>{c.ticker}</strong></td>
                        <td>{c.name}</td>
                        <td>{c.sector}</td>
                        <td>${c.startPrice.toFixed(2)}</td>
                        <td>${c.endPrice.toFixed(2)}</td>
                        <td style={{ color: c.percentChange >= 0 ? "#16a34a" : "#dc2626", fontWeight: 600 }}>
                          {c.percentChange >= 0 ? "+" : ""}{c.percentChange.toFixed(2)}%
                        </td>
                        <td>${c.periodLow.toFixed(2)}</td>
                        <td>${c.periodHigh.toFixed(2)}</td>
                        <td>${c.avgClose.toFixed(2)}</td>
                        <td>{c.tradingDays}</td>
                        <td>{c.missingDays}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {s3Result.excluded.length > 0 && (
                <div className={styles.summaryBox}>
                  Excluded: {s3Result.excluded.map((e) => `${e.ticker} (${e.reason})`).join(", ")}
                </div>
              )}

              <div className={styles.summaryBox}>
                {s3Result.comparisons.every((c) => c.missingDays === 0)
                  ? `All companies have a closing price on each of the ${s3Result.tradingDaysInRange} trading days in this range.`
                  : `Missing prices (left blank, not counted as zero): ${s3Result.comparisons
                      .filter((c) => c.missingDays > 0)
                      .map((c) => `${c.ticker} on ${c.missingDates.map(formatDate).join(", ")}`)
                      .join("; ")}.`}
              </div>

              <h3 className={styles.sectionHeading}>Daily Closing Prices</h3>
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      {s3Result.comparisons.map((c) => <th key={c.ticker}>{c.ticker}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {s3Result.dailyCloses.map((day) => (
                      <tr key={day.trade_date}>
                        <td>{formatDate(day.trade_date)}</td>
                        {s3Result.comparisons.map((c) => {
                          const close = day.closes[c.ticker];
                          return <td key={c.ticker}>{close === null || close === undefined ? "—" : `$${close.toFixed(2)}`}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* S6 Top Movers Output */}
          {s6Result && (
            <section className={styles.resultsArea}>
              <h2 className={styles.sectionHeading}>Top Movers</h2>

              <div className={styles.metaBar}>
                <span>Reported: <strong>{formatDate(s6Result.reportedRange.startDate)}</strong> to <strong>{formatDate(s6Result.reportedRange.endDate)}</strong></span>
                <span>Stocks Compared: <strong>{s6Result.tickersCompared}</strong></span>
                <span>Latency: <span className={styles.badge}>{s6Result.queryDurationMs} ms</span></span>
                {s6Result.cached && <span className={styles.badge} style={{ background: "#def7ec", color: "#03543f" }}>Cached (RAM)</span>}
              </div>

              {(s6Result.reportedRange.startAdjusted || s6Result.reportedRange.endAdjusted) && (
                <div className={styles.summaryBox}>
                  The market was closed on a date you picked, so the closest earlier trading day was used.
                </div>
              )}

              <MoversTable title="Biggest Gainers" movers={s6Result.gainers} />
              <MoversTable title="Biggest Losers" movers={s6Result.losers} />

              {s6Result.excluded.length > 0 && (
                <div className={styles.summaryBox}>
                  Left out (no price on one of the dates): {s6Result.excluded.join(", ")}
                </div>
              )}
            </section>
          )}

          {/* S2 ROI Output */}
          {s2Result && (
            <section className={styles.resultsArea}>
              <h2 className={styles.sectionHeading}>Financial Analytics Output</h2>

              <div className={styles.metaBar}>
                <span><strong>{s2Result.company.name}</strong> ({s2Result.company.sector})</span>
                <span>Holding Period: <strong>{s2Result.priceSummary.daysHeld} calendar days</strong></span>
                <span>Latency: <span className={styles.badge}>{s2Result.queryDurationMs} ms</span></span>
                {s2Result.cached && <span className={styles.badge} style={{ background: "#def7ec", color: "#03543f" }}>Cached (RAM)</span>}
              </div>

              <div className={styles.metricGrid}>
                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Total Return (ROI)</p>
                  <p className={styles.metricValue} style={{ color: s2Result.investment.percentageROI >= 0 ? "#16a34a" : "#dc2626" }}>
                    {s2Result.investment.percentageROI >= 0 ? "+" : ""}{s2Result.investment.percentageROI}%
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Net Profit / Loss</p>
                  <p className={styles.metricValue} style={{ color: s2Result.investment.netProfit >= 0 ? "#16a34a" : "#dc2626" }}>
                    {s2Result.investment.netProfit >= 0 ? "+" : ""}${s2Result.investment.netProfit.toLocaleString()}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Final Portfolio Value</p>
                  <p className={styles.metricValue} style={{ color: "#1e293b" }}>
                    ${s2Result.investment.finalValue.toLocaleString()}
                  </p>
                </div>

                <div className={styles.metricCard}>
                  <p className={styles.metricLabel}>Annualized Yield</p>
                  <p className={styles.metricValue} style={{ color: "#0284c7" }}>
                    {s2Result.investment.annualizedROI === null ? "n/a (under 30 days)" : `${s2Result.investment.annualizedROI}% / yr`}
                  </p>
                </div>
              </div>

              <div className={styles.summaryBox}>
                Purchased on <strong>{formatDate(s2Result.priceSummary.buyDate)}</strong> at <strong>${s2Result.priceSummary.buyPrice.toFixed(2)}</strong> ({s2Result.priceSummary.sharesBought} shares) → 
                Liquidated on <strong>{formatDate(s2Result.priceSummary.sellDate)}</strong> at <strong>${s2Result.priceSummary.sellPrice.toFixed(2)}</strong>.
              </div>
            </section>
          )}

          {/* S1 Historical Prices Output */}
          {s1Result && (
            <section className={styles.resultsArea}>
              <h2 className={styles.sectionHeading}>Historical Price Records</h2>

              <div className={styles.metaBar}>
                <span><strong>{s1Result.company.name}</strong> ({s1Result.company.sector})</span>
                <span>Trading Days: <strong>{s1Result.count}</strong></span>
                <span>Latency: <span className={styles.badge}>{s1Result.queryDurationMs} ms</span></span>
                {s1Result.cached && <span className={styles.badge} style={{ background: "#def7ec", color: "#03543f" }}>Cached (RAM)</span>}
              </div>

              {s1Result.count === 0 ? (
                <div className={styles.summaryBox}>
                  No stored prices for {s1Result.company.ticker} in this date range. Pick dates that include trading days (weekdays) covered by the loaded data.
                </div>
              ) : (
              <div className={styles.tableWrapper}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Open</th>
                      <th>High</th>
                      <th>Low</th>
                      <th>Close</th>
                      <th>Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s1Result.prices.map((p) => (
                      <tr key={p.trade_date}>
                        <td>{formatDate(p.trade_date)}</td>
                        <td>${Number(p.open_price).toFixed(2)}</td>
                        <td>${Number(p.high_price).toFixed(2)}</td>
                        <td>${Number(p.low_price).toFixed(2)}</td>
                        <td>${Number(p.close_price).toFixed(2)}</td>
                        <td>{Number(p.volume).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
