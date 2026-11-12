import { Link } from "react-router-dom";
import { useServiceViewController } from "./ServiceViewController";
import styles from "../../styles/ServiceView.module.css";

const DEFAULT_TICKERS = [
  "AAPL", "MSFT", "GOOGL", "AMZN", "TSLA", 
  "NVDA", "META", "JNJ", "JPM", "V"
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

export function ServiceViewPage() {
  const {
    serviceId,
    serviceName,
    serviceDesc,
    isRoi,
    ticker,
    setTicker,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    investment,
    setInvestment,
    loading,
    error,
    s1Result,
    s2Result,
    executeAnalysis,
  } = useServiceViewController();

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <Link to="/" className={styles.backLink}>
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

      <div className={styles.content}>
        <div className={styles.cardPanel}>
          <h2 className={styles.sectionHeading}>Configure Analysis Parameters</h2>

          <div className={styles.formGrid}>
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

            {isRoi && (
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
          </div>

          <button 
            type="button"
            className={styles.runButton} 
            onClick={executeAnalysis} 
            disabled={loading}
          >
            {loading ? "Computing Analytics..." : isRoi ? "Calculate ROI & Yield" : "Retrieve Stock Prices"}
          </button>

          {error && <div className={styles.errorBox}>{error}</div>}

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
                    {s2Result.investment.annualizedROI}% / yr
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
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
