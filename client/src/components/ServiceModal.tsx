import { useState } from "react";
import type { Service } from "../api/types";
import styles from "./ServiceModal.module.css";

interface ServiceModalProps {
  service: Service;
  onClose: () => void;
}

const DEFAULT_TICKERS = [
  "AAPL", "MSFT", "GOOGL", "AMZN", "TSLA", 
  "NVDA", "META", "JNJ", "JPM", "V"
];

interface PriceRow {
  trade_date: string;
  open_price: string;
  high_price: string;
  low_price: string;
  close_price: string;
  volume: string;
}

interface S1Response {
  company: {
    ticker: string;
    name: string;
    sector: string;
    currency: string;
  };
  count: number;
  queryDurationMs: number;
  cached?: boolean;
  prices: PriceRow[];
}

interface S2Response {
  serviceId: string;
  company: {
    ticker: string;
    name: string;
    sector: string;
    currency: string;
  };
  investment: {
    initialAmount: number;
    finalValue: number;
    netProfit: number;
    percentageROI: number;
    annualizedROI: number;
  };
  priceSummary: {
    buyDate: string;
    buyPrice: number;
    sellDate: string;
    sellPrice: number;
    sharesBought: number;
    daysHeld: number;
  };
  cached?: boolean;
  queryDurationMs: number;
}

export function ServiceModal({ service, onClose }: ServiceModalProps) {
  const [ticker, setTicker] = useState("AAPL");
  const [startDate, setStartDate] = useState("2026-10-01");
  const [endDate, setEndDate] = useState("2026-11-10");
  const [investment, setInvestment] = useState("10000");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [s1Result, setS1Result] = useState<S1Response | null>(null);
  const [s2Result, setS2Result] = useState<S2Response | null>(null);

  const isHistorical = service.serviceId.includes("historical") || service.serviceId.includes("s1") || service.url.includes("5001");
  const isRoi = service.serviceId.includes("roi") || service.serviceId.includes("s2") || service.url.includes("5002");

  async function handleRun() {
    setLoading(true);
    setError(null);
    setS1Result(null);
    setS2Result(null);

    try {
      if (isRoi) {
        const baseUrl = service.url.startsWith("http://") || service.url.startsWith("https://") 
          ? service.url 
          : "http://localhost:5002";
        const url = new URL("/api/roi", baseUrl);
        url.searchParams.set("ticker", ticker);
        url.searchParams.set("startDate", startDate);
        url.searchParams.set("endDate", endDate);
        url.searchParams.set("investment", investment);

        const res = await fetch(url.toString());
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setS2Result(data);
      } else {
        const baseUrl = service.url.startsWith("http://") || service.url.startsWith("https://") 
          ? service.url 
          : "http://localhost:5001";
        const url = new URL("/api/historical", baseUrl);
        url.searchParams.set("ticker", ticker);
        url.searchParams.set("startDate", startDate);
        url.searchParams.set("endDate", endDate);

        const res = await fetch(url.toString());
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setS1Result(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run analysis");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.backdrop} onClick={onClose} role="dialog" aria-modal="true">
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <header className={styles.header}>
          <div>
            <h2 className={styles.title}>{service.name} ({service.serviceId})</h2>
            <p className={styles.subtitle}>{service.description}</p>
          </div>
          <button className={styles.closeButton} onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <div className={styles.body}>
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
            className={styles.runButton} 
            onClick={handleRun} 
            disabled={loading}
          >
            {loading ? "Running Calculation..." : isRoi ? "Calculate Stock ROI" : "Execute Query"}
          </button>

          {error && <div className={styles.errorBox}>{error}</div>}

          {/* S2 ROI Results View */}
          {s2Result && (
            <div style={{ marginTop: "1.25rem", display: "grid", gap: "1rem" }}>
              <div className={styles.metaBar}>
                <span><strong>{s2Result.company.name}</strong> ({s2Result.company.ticker})</span>
                <span>Holding Period: <strong>{s2Result.priceSummary.daysHeld} days</strong></span>
                <span>Latency: <span className={styles.badge}>{s2Result.queryDurationMs} ms</span></span>
                {s2Result.cached && <span className={styles.badge}>Cached (RAM)</span>}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "1rem" }}>
                <div style={{ background: "#f8fafc", padding: "1rem", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "#64748b" }}>TOTAL RETURN (ROI)</p>
                  <p style={{ margin: "0.35rem 0 0", fontSize: "1.5rem", fontWeight: 700, color: s2Result.investment.percentageROI >= 0 ? "#16a34a" : "#dc2626" }}>
                    {s2Result.investment.percentageROI >= 0 ? "+" : ""}{s2Result.investment.percentageROI}%
                  </p>
                </div>

                <div style={{ background: "#f8fafc", padding: "1rem", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "#64748b" }}>NET PROFIT / LOSS</p>
                  <p style={{ margin: "0.35rem 0 0", fontSize: "1.5rem", fontWeight: 700, color: s2Result.investment.netProfit >= 0 ? "#16a34a" : "#dc2626" }}>
                    {s2Result.investment.netProfit >= 0 ? "+" : ""}${s2Result.investment.netProfit.toLocaleString()}
                  </p>
                </div>

                <div style={{ background: "#f8fafc", padding: "1rem", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "#64748b" }}>FINAL PORTFOLIO VALUE</p>
                  <p style={{ margin: "0.35rem 0 0", fontSize: "1.5rem", fontWeight: 700, color: "#1e293b" }}>
                    ${s2Result.investment.finalValue.toLocaleString()}
                  </p>
                </div>

                <div style={{ background: "#f8fafc", padding: "1rem", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                  <p style={{ margin: 0, fontSize: "0.8rem", color: "#64748b" }}>ANNUALIZED YIELD</p>
                  <p style={{ margin: "0.35rem 0 0", fontSize: "1.5rem", fontWeight: 700, color: "#0284c7" }}>
                    {s2Result.investment.annualizedROI}% / yr
                  </p>
                </div>
              </div>

              <div style={{ background: "#ffffff", padding: "1rem", borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "0.9rem" }}>
                <p style={{ margin: 0, color: "#475569" }}>
                  Purchased on <strong>{s2Result.priceSummary.buyDate}</strong> at <strong>${s2Result.priceSummary.buyPrice.toFixed(2)}</strong> ({s2Result.priceSummary.sharesBought} shares) → 
                  Sold on <strong>{s2Result.priceSummary.sellDate}</strong> at <strong>${s2Result.priceSummary.sellPrice.toFixed(2)}</strong>.
                </p>
              </div>
            </div>
          )}

          {/* S1 Historical Prices Results View */}
          {s1Result && (
            <>
              <div className={styles.metaBar}>
                <span><strong>{s1Result.company.name}</strong> ({s1Result.company.sector})</span>
                <span>Records: <strong>{s1Result.count}</strong></span>
                <span>Latency: <span className={styles.badge}>{s1Result.queryDurationMs} ms</span></span>
                {s1Result.cached && <span className={styles.badge}>Cached</span>}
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
                        <td>{p.trade_date}</td>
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
