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

export function useServiceViewController() {
  const { serviceId } = useParams<{ serviceId: string }>();

  const { data: registryData } = useQuery({
    queryKey: ["services", ""],
    queryFn: () => searchServices(""),
  });

  const service: Service | undefined = registryData?.services.find(
    (s) => s.serviceId === serviceId
  );

  const [ticker, setTicker] = useState("AAPL");
  const [startDate, setStartDate] = useState("2026-10-01");
  const [endDate, setEndDate] = useState("2026-11-10");
  const [investment, setInvestment] = useState("10000");
  const [limit, setLimit] = useState("5");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [s1Result, setS1Result] = useState<S1Response | null>(null);
  const [s2Result, setS2Result] = useState<S2Response | null>(null);
  const [s6Result, setS6Result] = useState<S6Response | null>(null);

  const id = serviceId?.toLowerCase() || "";
  const isRoi = id.includes("roi") || id.includes("s2") || service?.url?.includes("5002");
  const isTopMovers = id.includes("top-movers") || id.includes("s6") || Boolean(service?.url?.includes("5006"));
  const serviceName = service?.name || (isTopMovers ? "Top Movers Search" : isRoi ? "Stock ROI Calculator" : "Historical Stock Lookup");
  const serviceDesc = service?.description || (isTopMovers
    ? "Find the biggest gainers and losers across all tracked stocks between two dates."
    : isRoi 
    ? "Calculate percentage return on investment, annualized yield, and net profit over date ranges."
    : "Query daily OHLCV historical time-series data for S&P 500 equities.");

  async function executeAnalysis() {
    setLoading(true);
    setError(null);
    setS1Result(null);
    setS2Result(null);
    setS6Result(null);

    try {
      if (isTopMovers) {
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
    isTopMovers,
    ticker,
    setTicker,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    investment,
    setInvestment,
    limit,
    setLimit,
    loading,
    error,
    s1Result,
    s2Result,
    s6Result,
    executeAnalysis,
  };
}
