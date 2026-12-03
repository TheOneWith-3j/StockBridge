import { useState } from "react";
import { useParams } from "react-router-dom";
import { useServiceCatalog } from "../../api/useServiceCatalog";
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
    annualizedROI: number | null;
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
  missingDays: number;
  missingDates: string[];
}

export interface S3Response {
  serviceId: string;
  requestedRange: { startDate: string; endDate: string };
  count: number;
  bestPerformer: CompanyComparisonItem;
  worstPerformer: CompanyComparisonItem;
  comparisons: CompanyComparisonItem[];
  tradingDaysInRange: number;
  dailyCloses: Array<{ trade_date: string; closes: Record<string, number | null> }>;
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
    annualizedReturnPct: number | null;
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
  trend: "Uptrend" | "Downtrend" | "Sideways" | "Insufficient data";
  notice: string | null;
  tradingDaysInRange: number;
  lookbackDaysAvailable: number;
  series: MovingAveragePoint[];
  cached?: boolean;
  queryDurationMs: number;
}

export type ServiceKind =
  | "historical"
  | "roi"
  | "compare"
  | "priceAlert"
  | "portfolio"
  | "topMovers"
  | "movingAverage";

// form is picked from the service id prefix (s1-, s2-, ...)
const KIND_BY_PREFIX: Record<string, ServiceKind> = {
  s1: "historical",
  s2: "roi",
  s3: "compare",
  s4: "priceAlert",
  s5: "portfolio",
  s6: "topMovers",
  s7: "movingAverage",
};

const ENDPOINT_BY_KIND: Record<ServiceKind, string> = {
  historical: "/api/historical",
  roi: "/api/roi",
  compare: "/api/compare",
  priceAlert: "/api/price-alert",
  portfolio: "/api/portfolio",
  topMovers: "/api/top-movers",
  movingAverage: "/api/moving-average",
};

export function serviceKindOf(serviceId: string): ServiceKind | null {
  return KIND_BY_PREFIX[serviceId.toLowerCase().split("-")[0]] ?? null;
}

// keeps any base path that is part of the registered url
export function serviceEndpointUrl(serviceUrl: string, path: string): URL {
  const base = new URL(serviceUrl, window.location.origin);
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  return new URL(path.replace(/^\/+/, ""), base);
}

export function useServiceViewController() {
  const { serviceId = "" } = useParams<{ serviceId: string }>();
  const catalog = useServiceCatalog();

  const service: Service | undefined = catalog.allServices.find((s) => s.serviceId === serviceId);
  const kind = serviceKindOf(serviceId);
  const isUnavailable = !catalog.isLoading && !service;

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

  const isRoi = kind === "roi";
  const isCompare = kind === "compare";
  const isPriceAlert = kind === "priceAlert";
  const isPortfolio = kind === "portfolio";
  const isTopMovers = kind === "topMovers";
  const isMovingAvg = kind === "movingAverage";
  const serviceName = service?.name ?? serviceId;
  const serviceDesc = service?.description ?? "";

  function clearResults() {
    setS1Result(null);
    setS2Result(null);
    setS3Result(null);
    setS4Result(null);
    setS5Result(null);
    setS6Result(null);
    setS7Result(null);
  }

  function requestParams(serviceKind: ServiceKind): Record<string, string> {
    const range = { startDate, endDate };
    switch (serviceKind) {
      case "historical":
      case "movingAverage":
        return { ticker, ...range };
      case "roi":
        return { ticker, ...range, investment };
      case "compare":
        return { tickers: compareTickers, ...range };
      case "priceAlert":
        return { ticker, ...range, targetPrice, condition: alertCondition };
      case "portfolio":
        return { holdings: holdingsInput, ...range, investment };
      case "topMovers":
        return { ...range, limit };
    }
  }

  function storeResult(serviceKind: ServiceKind, data: unknown) {
    switch (serviceKind) {
      case "historical": return setS1Result(data as S1Response);
      case "roi": return setS2Result(data as S2Response);
      case "compare": return setS3Result(data as S3Response);
      case "priceAlert": return setS4Result(data as S4Response);
      case "portfolio": return setS5Result(data as S5Response);
      case "topMovers": return setS6Result(data as S6Response);
      case "movingAverage": return setS7Result(data as S7Response);
    }
  }

  async function executeAnalysis() {
    clearResults();
    if (!service || !kind) {
      setError(`${serviceName || "This service"} is not registered right now, so it cannot be called.`);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const url = serviceEndpointUrl(service.url, ENDPOINT_BY_KIND[kind]);
      for (const [key, value] of Object.entries(requestParams(kind))) {
        url.searchParams.set(key, value);
      }

      const res = await fetch(url.toString());
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `The service answered with HTTP ${res.status}`);
      storeResult(kind, data);
    } catch (err) {
      if (err instanceof TypeError) {
        setError(`${service.name} could not be reached. It may have just been shut down; check the catalog for available services.`);
      } else {
        setError(err instanceof Error ? err.message : "Failed to execute service request");
      }
    } finally {
      setLoading(false);
    }
  }

  return {
    serviceId,
    service,
    isUnavailable,
    isRegistryLoading: catalog.isLoading,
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
