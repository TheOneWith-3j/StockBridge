import type { Service } from "../api/types";

const serviceDefinitions: Array<[string, string, string, string[]]> = [
  ["S1", "Historical Stock Lookup", "Explore daily open, high, low, close, and volume data.", ["history", "prices"]],
  ["S2", "Stock ROI Calculator", "Calculate percentage gain or loss between two dates.", ["returns", "risk"]],
  ["S3", "Company Comparison", "Compare closing prices and performance across companies.", ["comparison", "performance"]],
  ["S4", "Stock Price Alert", "Find when a historical price target was reached.", ["alerts", "targets"]],
  ["S5", "Portfolio Performance", "Measure the historical return of a collection of holdings.", ["portfolio", "returns"]],
  ["S6", "Top Movers Search", "Find the largest gainers and losers for a date range.", ["market", "ranking"]],
  ["S7", "Moving Average", "View 20-day and 50-day averages with a trend label.", ["trend", "indicators"]]
];

export const services: Service[] = serviceDefinitions.map(([id, name, description, tags]) => ({
  serviceId: id.toLowerCase(),
  name,
  description,
  tags,
  version: "0.1.0",
  url: `/services/${id.toLowerCase()}`,
  lastHeartbeat: new Date().toISOString()
}));
