import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { App } from "./App";

const TICKERS = [
  { ticker: "AAPL", name: "Apple Inc.", sector: "Technology" },
  { ticker: "MSFT", name: "Microsoft Corporation", sector: "Technology" },
  { ticker: "NVDA", name: "NVIDIA Corporation", sector: "Technology" },
  { ticker: "GOOGL", name: "Alphabet Inc. (Class A)", sector: "Communication Services" },
];

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  window.__CONFIG__ = {};
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
    if (String(input).startsWith("/api/loader")) {
      return Promise.resolve(Response.json({ configured: false }));
    }
    return Promise.resolve(Response.json({
      services: [{
        serviceId: "s7",
        name: "Moving Average",
        description: "View moving averages.",
        url: "/services/s7",
        version: "0.1.0",
        tags: ["trend"],
        lastHeartbeat: new Date().toISOString()
      }]
    }));
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.__CONFIG__;
});

function renderApp() {
  return render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>);
}

describe("service discovery", () => {
  it("shows the architecture overview and live registry snapshot", async () => {
    renderApp();
    expect(await screen.findByText("StockBridge, from discovery to data.")).toBeInTheDocument();
    expect(await screen.findByText("1 service currently discoverable")).toBeInTheDocument();
    expect(screen.getByText("Primary registry responding")).toBeInTheDocument();
    expect(screen.getByText("Shared historical market data")).toBeInTheDocument();
  });

  it("keeps the failover walkthrough explicitly simulated", async () => {
    const user = userEvent.setup();
    renderApp();
    expect(await screen.findByText("Primary registry responding")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Fail over/i }));
    await user.click(screen.getByRole("button", { name: "Simulate primary failure" }));
    expect(screen.getByText(/SIMULATION · LIVE REGISTRIES UNCHANGED/i)).toBeInTheDocument();
    expect(screen.getByText(/Simulated: primary unavailable/i)).toBeInTheDocument();
    expect(screen.getByText("Primary registry responding")).toBeInTheDocument();
  });

  it("keeps the catalog and analysis routes reachable from the overview", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("link", { name: "Service catalog" }));
    expect(await screen.findByLabelText("Search services")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: /Open service/i }));
    expect(await screen.findByRole("heading", { name: "Moving Average" })).toBeInTheDocument();
    expect(screen.getByText("Configure Analysis Parameters")).toBeInTheDocument();
  });

  it("does not start a loader job unless its confirmation is accepted", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith("/api/loader")) {
        return Promise.resolve(Response.json({
          configured: true,
          seedAvailable: true,
          liveAvailable: true,
          operatorAuthorizationRequired: true,
          tickers: TICKERS,
        }));
      }
      return Promise.resolve(Response.json({ services: [] }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderApp();

    await user.type(await screen.findByLabelText("Operator access code"), "operator-secret");
    await user.click(screen.getByRole("button", { name: "Load CSV seed" }));

    expect(confirm).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls.filter(([input, init]) => String(input).startsWith("/api/loader") && init?.method === "POST")).toHaveLength(0);
    confirm.mockRestore();
  });

  it("allows local CSV seeding without displaying or requiring an operator code", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/loader/run" && init?.method === "POST") {
        return Promise.resolve(Response.json({
          run: {
            runName: "stockbridge-loader-seed-a1b2c3d4",
            jobName: "local-data-loader",
            status: "running",
            createdAt: new Date().toISOString(),
            startedAt: new Date().toISOString(),
            completedAt: null,
            instances: { succeeded: 0, failed: 0, running: 1, waiting: 0, pending: 0, unknown: 0 },
          },
        }, { status: 202 }));
      }
      if (String(input).startsWith("/api/loader")) {
        return Promise.resolve(Response.json({
          configured: true,
          seedAvailable: true,
          liveAvailable: false,
          operatorAuthorizationRequired: false,
          tickers: TICKERS,
        }));
      }
      return Promise.resolve(Response.json({ services: [] }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderApp();

    await user.click(await screen.findByRole("button", { name: "Load CSV seed" }));

    const post = fetchMock.mock.calls.find(([input, init]) => String(input) === "/api/loader/run" && init?.method === "POST");
    expect(post).toBeDefined();
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      action: "seed",
      tickers: TICKERS.map(({ ticker }) => ticker),
    });
    expect(screen.queryByLabelText("Operator access code")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Alpha Vantage" })).toBeDisabled();
    confirmation.mockRestore();
  });

  it("limits a seed run to the requested first N tickers", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/loader/run" && init?.method === "POST") {
        return Promise.resolve(Response.json({
          run: {
            runName: "stockbridge-loader-seed-a1b2c3d4",
            jobName: "local-data-loader",
            status: "running",
            createdAt: new Date().toISOString(),
            startedAt: new Date().toISOString(),
            completedAt: null,
            instances: { succeeded: 0, failed: 0, running: 1, waiting: 0, pending: 0, unknown: 0 },
          },
        }, { status: 202 }));
      }
      if (String(input).startsWith("/api/loader")) {
        return Promise.resolve(Response.json({
          configured: true,
          seedAvailable: true,
          liveAvailable: false,
          operatorAuthorizationRequired: false,
          tickers: TICKERS,
        }));
      }
      return Promise.resolve(Response.json({ services: [] }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderApp();

    const countInput = await screen.findByLabelText("Number of tickers");
    await user.clear(countInput);
    await user.type(countInput, "3");
    await user.click(screen.getByRole("button", { name: "Load CSV seed" }));

    const post = fetchMock.mock.calls.find(([input, init]) => String(input) === "/api/loader/run" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      action: "seed",
      tickers: TICKERS.slice(0, 3).map(({ ticker }) => ticker),
    });
    confirmation.mockRestore();
  });

  it("lets a live refresh run for individually selected tickers", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/loader/run" && init?.method === "POST") {
        return Promise.resolve(Response.json({
          run: {
            runName: "stockbridge-loader-load-a1b2c3d4",
            jobName: "local-data-loader",
            status: "running",
            createdAt: new Date().toISOString(),
            startedAt: new Date().toISOString(),
            completedAt: null,
            instances: { succeeded: 0, failed: 0, running: 1, waiting: 0, pending: 0, unknown: 0 },
          },
        }, { status: 202 }));
      }
      if (String(input).startsWith("/api/loader")) {
        return Promise.resolve(Response.json({
          configured: true,
          seedAvailable: true,
          liveAvailable: true,
          operatorAuthorizationRequired: false,
          tickers: TICKERS,
        }));
      }
      return Promise.resolve(Response.json({ services: [] }));
    });
    vi.stubGlobal("fetch", fetchMock);
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderApp();

    await user.click(await screen.findByRole("button", { name: "Choose specific tickers" }));
    await user.click(screen.getByRole("button", { name: "Clear" }));
    await user.click(screen.getByRole("checkbox", { name: "Select AAPL" }));
    await user.click(screen.getByRole("checkbox", { name: "Select NVDA" }));
    await user.click(screen.getByRole("button", { name: "Alpha Vantage" }));
    await user.click(screen.getByRole("checkbox", { name: "Refresh even if recently loaded" }));
    await user.click(screen.getByRole("button", { name: "Refresh from Alpha Vantage" }));

    const post = fetchMock.mock.calls.find(([input, init]) => String(input) === "/api/loader/run" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      action: "load",
      tickers: ["AAPL", "NVDA"],
      forceRefresh: true,
    });
    confirmation.mockRestore();
  });
});

describe("dynamic availability", () => {
  it("shows a deregistered service as unavailable and never calls it", async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL) => Promise.resolve(Response.json({ services: [] })));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState({}, "", "/service/s2-roi-calculator");
    renderApp();

    expect(await screen.findByText(/s2-roi-calculator is not registered right now/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Calculate ROI & Yield" })).toBeDisabled();
    expect(fetchMock.mock.calls.every(([input]) => !String(input).includes("/api/roi"))).toBe(true);
  });

  it("calls the service at the URL the registry advertises", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input).startsWith("https://roi.example.com/")) {
        return Promise.resolve(Response.json({ error: "Ticker AAPL not found" }, { status: 404 }));
      }
      return Promise.resolve(Response.json({
        services: [{
          serviceId: "s2-roi-calculator",
          name: "Stock ROI Calculator",
          description: "Return on investment.",
          url: "https://roi.example.com",
          version: "1.0.0",
          lastHeartbeat: Date.now(),
        }],
      }));
    });
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState({}, "", "/service/s2-roi-calculator");
    renderApp();

    const run = await screen.findByRole("button", { name: "Calculate ROI & Yield" });
    await vi.waitFor(() => expect(run).toBeEnabled());
    await user.click(run);

    expect(await screen.findByText("Ticker AAPL not found")).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([input]) => String(input).startsWith("https://roi.example.com/"));
    expect(String(call?.[0])).toMatch(/^https:\/\/roi\.example\.com\/api\/roi\?ticker=AAPL&/);
  });

  it("sends catalog searches to the registry", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((_input: RequestInfo | URL) => Promise.resolve(Response.json({ services: [] })));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState({}, "", "/services");
    renderApp();

    await user.type(await screen.findByLabelText("Search services"), "roi");
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some(([input]) => String(input).endsWith("/services?q=roi"))).toBe(true)
    );
  });
});
