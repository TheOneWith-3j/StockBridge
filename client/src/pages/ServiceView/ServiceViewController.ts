import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { searchServices } from "../../api/registryClient";
import type { Service } from "../../api/types";

export interface PriceRow {
  trade_date: string;
  open_price: string;
  high_price: string;
  low_price: string;
  close_price: string;
  volume: string;
}

export interface S1Response {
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

export interface S2Response {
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

export interface Mover {
  rank: number;
  ticker: string;
  name: string;
  startPrice: number;
  endPrice: number;
  percentChange: number;
}

export interface CompanyComparisonItem {
  rank: number;
  ticker: string;
  name: string;
  sector: string;
  currency: string;
  startDate: string;
  endDate: string;
  startPrice: number;
  endPrice: number;
  percentChange: number;
  periodHigh: number;
  periodLow: number;
  avgClose: number;
  tradingDays: number;
}

export interface S3Response {
  serviceId: string;
  requestedRange: { startDate: string; endDate: string };
  count: number;
  bestPerformer: CompanyComparisonItem;
  worstPerformer: CompanyComparisonItem;
  comparisons: CompanyComparisonItem[];
  excluded: Array<{ ticker: string; reason: string }>;
  cached?: boolean;
  queryDurationMs: number;
}

export interface PriceAlertHit {
  trade_date: string;
  matchedPrice: number;
  open_price: number;
  high_price: number;
  low_price: number;
  close_price: number;
}

export interface S4Response {
  serviceId: string;
  company: {
    ticker: string;
    name: string;
    sector: string;
    currency: string;
  };
  alertConfig: {
    targetPrice: number;
    condition: "above" | "below";
    priceField: "intraday" | "close";
    startDate: string;
    endDate: string;
  };
  triggered: boolean;
  hitCount: number;
  firstTriggeredDate: string | null;
  lastTriggeredDate: string | null;
  periodHigh: number | null;
  periodLow: number | null;
  tradingDaysEvaluated: number;
  hits: PriceAlertHit[];
  cached?: boolean;
  queryDurationMs: number;
}

export interface PortfolioHoldingResult {
  ticker: string;
  name: string;
  sector: string;
  weightPct: number;
  allocatedAmount: number;
  shares: number;
  buyPrice: number;
  sellPrice: number;
  finalValue: number;
  netProfit: number;
  returnPct: number;
  tradingDays: number;
}

export interface S5Response {
  serviceId: string;
  requestedRange: { startDate: string; endDate: string };
  summary: {
    initialInvestment: number;
    finalValue: number;
    netProfit: number;
    totalReturnPct: number;
    annualizedReturnPct: number;
    holdingDays: number;
    holdingsCount: number;
  };
  bestHolding: PortfolioHoldingResult;
  worstHolding: PortfolioHoldingResult;
  breakdown: PortfolioHoldingResult[];
  excluded: Array<{ ticker: string; reason: string }>;
  cached?: boolean;
  queryDurationMs: number;
}

export interface S6Response {
  serviceId: string;
  requestedRange: { startDate: string; endDate: string };
  reportedRange: {
    startDate: string;
    endDate: string;
    startAdjusted: boolean;
    endAdjusted: boolean;
  };
  limit: number;
  tickersCompared: number;
  gainers: Mover[];
  losers: Mover[];
  excluded: string[];
  cached?: boolean;
  queryDurationMs: number;
}

export interface MovingAveragePoint {
  trade_date: string;
  close: number;
  sma20: number | null;
  sma50: number | null;
}

export interface S7Response {
  serviceId: string;
  company: {
    ticker: string;
    name: string;
    sector: string;
    currency: string;
  };
  requestedRange: { startDate: string; endDate: string };
  asOfDate: string;
  latestClose: number;
  sma20: number | null;
  sma50: number | null;
  trend: string;
  tradingDaysInRange: number;
  lookbackDaysAvailable: number;
  series: MovingAveragePoint[];
  cached?: boolean;
  queryDurationMs: number;
}

export function useServiceViewController() {
  const { serviceId } = useParams<{ serviceId: string }>();

  const { data: registryData } = useQuery({
    queryKey: ["services", "all"],
    queryFn: () => searchServices(""),
  });

  const service: Service | undefined = registryData?.services.find(
    (s) => s.serviceId === serviceId
  );

  const [ticker, setTicker] = useState("AAPL");
  const [compareTickers, setCompareTickers] = useState("AAPL,MSFT,GOOGL");
  const [startDate, setStartDate] = useState("2026-10-01");
  const [endDate, setEndDate] = useState("2026-11-10");
  const [investment, setInvestment] = useState("10000");
  const [holdingsInput, setHoldingsInput] = useState("AAPL:40,MSFT:35,GOOGL:25");
  const [targetPrice, setTargetPrice] = useState("350");
  const [alertCondition, setAlertCondition] = useState<"above" | "below">("above");
  const [limit, setLimit] = useState("5");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [s1Result, setS1Result] = useState<S1Response | null>(null);
  const [s2Result, setS2Result] = useState<S2Response | null>(null);
  const [s3Result, setS3Result] = useState<S3Response | null>(null);
  const [s4Result, setS4Result] = useState<S4Response | null>(null);
  const [s5Result, setS5Result] = useState<S5Response | null>(null);
  const [s6Result, setS6Result] = useState<S6Response | null>(null);
  const [s7Result, setS7Result] = useState<S7Response | null>(null);

  const id = serviceId?.toLowerCase() || "";
  const isRoi = id.includes("roi") || id.includes("s2") || service?.url?.includes("5002");
  const isCompare = id.includes("compare") || id.includes("comparison") || id.includes("s3") || Boolean(service?.url?.includes("5003"));
  const isPriceAlert = id.includes("alert") || id.includes("s4") || Boolean(service?.url?.includes("5004"));
  const isPortfolio = id.includes("portfolio") || id.includes("s5") || Boolean(service?.url?.includes("5005"));
  const isTopMovers = id.includes("top-movers") || id.includes("s6") || Boolean(service?.url?.includes("5006"));
  const isMovingAvg = id.includes("moving-average") || id.includes("s7") || Boolean(service?.url?.includes("5007"));
  const serviceName = service?.name || (isPortfolio ? "Portfolio Performance" : isPriceAlert ? "Stock Price Alert" : isMovingAvg ? "Moving Average" : isTopMovers ? "Top Movers Search" : isCompare ? "Company Comparison" : isRoi ? "Stock ROI Calculator" : "Historical Stock Lookup");
  const serviceDesc = service?.description || (isPortfolio
    ? "Calculate weighted historical returns, profit, and annualized yield across a multi-stock portfolio."
    : isPriceAlert
    ? "Evaluate when a stock reached a target price (above or below) across a historical date range."
    : isMovingAvg
    ? "Compute 20-day and 50-day simple moving averages (SMA) with bullish/bearish trend classification."
    : isTopMovers
    ? "Find the biggest gainers and losers across all tracked stocks between two dates."
    : isCompare
    ? "Compare historical stock performance, returns, and price ranges across multiple companies over a common date range."
    : isRoi 
    ? "Calculate percentage return on investment, annualized yield, and net profit over date ranges."
    : "Query daily OHLCV historical time-series data for S&P 500 equities.");

  async function executeAnalysis() {
    setLoading(true);
    setError(null);
    setS1Result(null);
    setS2Result(null);
    setS3Result(null);
    setS4Result(null);
    setS5Result(null);
    setS6Result(null);
    setS7Result(null);

    try {
      if (isPortfolio) {
        const baseUrl = service?.url && (service.url.startsWith("http://") || service.url.startsWith("https://"))
          ? service.url
          : "http://localhost:5005";

        const url = new URL("/api/portfolio", baseUrl);
        url.searchParams.set("holdings", holdingsInput);
        url.searchParams.set("startDate", startDate);
        url.searchParams.set("endDate", endDate);
        url.searchParams.set("investment", investment);

        const res = await fetch(url.toString());
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setS5Result(data);
      } else if (isPriceAlert) {
        const baseUrl = service?.url && (service.url.startsWith("http://") || service.url.startsWith("https://"))
          ? service.url
          : "http://localhost:5004";

        const url = new URL("/api/price-alert", baseUrl);
        url.searchParams.set("ticker", ticker);
        url.searchParams.set("startDate", startDate);
        url.searchParams.set("endDate", endDate);
        url.searchParams.set("targetPrice", targetPrice);
        url.searchParams.set("condition", alertCondition);

        const res = await fetch(url.toString());
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setS4Result(data);
      } else if (isMovingAvg) {
        const baseUrl = service?.url && (service.url.startsWith("http://") || service.url.startsWith("https://"))
          ? service.url
          : "http://localhost:5007";

        const url = new URL("/api/moving-average", baseUrl);
        url.searchParams.set("ticker", ticker);
        url.searchParams.set("startDate", startDate);
        url.searchParams.set("endDate", endDate);

        const res = await fetch(url.toString());
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setS7Result(data);
      } else if (isCompare) {
        const baseUrl = service?.url && (service.url.startsWith("http://") || service.url.startsWith("https://"))
          ? service.url
          : "http://localhost:5003";

        const url = new URL("/api/compare", baseUrl);
        url.searchParams.set("tickers", compareTickers);
        url.searchParams.set("startDate", startDate);
        url.searchParams.set("endDate", endDate);

        const res = await fetch(url.toString());
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setS3Result(data);
      } else if (isTopMovers) {
        const baseUrl = service?.url && (service.url.startsWith("http://") || service.url.startsWith("https://"))
          ? service.url
          : "http://localhost:5006";

        const url = new URL("/api/top-movers", baseUrl);
        url.searchParams.set("startDate", startDate);
        url.searchParams.set("endDate", endDate);
        url.searchParams.set("limit", limit);

        const res = await fetch(url.toString());
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setS6Result(data);
      } else if (isRoi) {
        const baseUrl = service?.url && (service.url.startsWith("http://") || service.url.startsWith("https://"))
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
        const baseUrl = service?.url && (service.url.startsWith("http://") || service.url.startsWith("https://"))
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
      setError(err instanceof Error ? err.message : "Failed to execute service request");
    } finally {
      setLoading(false);
    }
  }

  return {
    serviceId,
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
  };
}
