import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
    new Response(JSON.stringify({
      services: [{
        serviceId: "s7",
        name: "Moving Average",
        description: "View moving averages.",
        url: "/services/s7",
        version: "0.1.0",
        tags: ["trend"],
        lastHeartbeat: new Date().toISOString()
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } })
  ));
});

function renderApp() {
  return render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>);
}

describe("service discovery", () => {
  it("shows discovered services", async () => {
    renderApp();
    expect(await screen.findByText("Moving Average")).toBeInTheDocument();
    expect(screen.getByText(/Primary Registry/i)).toBeInTheDocument();
  });
});
