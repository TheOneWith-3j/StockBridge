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

export function ServiceModal({ service, onClose }: ServiceModalProps) {
  const [ticker, setTicker] = useState("AAPL");
  const [startDate, setStartDate] = useState("2026-10-01");
  const [endDate, setEndDate] = useState("2026-11-10");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<S1Response | null>(null);

  const isHistoricalService = service.serviceId === "historical-lookup" || service.serviceId === "s1-historical-lookup" || service.url.includes("5001");

  async function handleRun() {
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const endpoint = isHistoricalService ? "/api/historical" : "/api/roi";
      const baseUrl = service.url.startsWith("http://") || service.url.startsWith("https://") 
        ? service.url 
        : `http://localhost:5001`;
      
      const url = new URL(endpoint, baseUrl);
      
      if (isHistoricalService) {
        url.searchParams.set("ticker", ticker);
        url.searchParams.set("startDate", startDate);
        url.searchParams.set("endDate", endDate);
      }

      const res = await fetch(url.toString());
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      setResult(data);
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
          </div>

          <button 
            className={styles.runButton} 
            onClick={handleRun} 
            disabled={loading}
          >
            {loading ? "Running Query..." : "Execute Query"}
          </button>

          {error && <div className={styles.errorBox}>{error}</div>}

          {result && (
            <>
              <div className={styles.metaBar}>
                <span><strong>{result.company.name}</strong> ({result.company.sector})</span>
                <span>Records: <strong>{result.count}</strong></span>
                <span>Latency: <span className={styles.badge}>{result.queryDurationMs} ms</span></span>
                {result.cached && <span className={styles.badge}>Cached</span>}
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
                    {result.prices.map((p) => (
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
