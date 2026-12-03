import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRegistryPreference, searchServices } from "./registryClient";
import { serviceEndpointUrl, serviceKindOf } from "../pages/ServiceView/ServiceViewController";

const PRIMARY = "http://primary:4001";
const BACKUP = "http://backup:4002";
const SERVICE = { serviceId: "s1-historical-lookup", name: "Historical Stock Lookup", url: "http://localhost:5001" };

let primaryUp = true;

beforeEach(() => {
  primaryUp = true;
  resetRegistryPreference();
  window.__CONFIG__ = { registryUrls: [PRIMARY, BACKUP], apiMode: "live" };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith(PRIMARY)) {
      if (!primaryUp) throw new TypeError("Failed to fetch");
      return Response.json({ services: [SERVICE], role: "PRIMARY" });
    }
    return Response.json({ services: [SERVICE], role: "BACKUP" });
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete window.__CONFIG__;
});

describe("registry client", () => {
  it("uses the primary registry while it answers", async () => {
    const result = await searchServices("");
    expect(result.registryRole).toBe("primary");
    expect(result.registryUrl).toBe(PRIMARY);
  });

  it("fails over to the backup registry when the primary is down", async () => {
    primaryUp = false;
    const result = await searchServices("");
    expect(result.registryRole).toBe("backup");
    expect(result.registryUrl).toBe(BACKUP);
    expect(result.services[0].serviceId).toBe("s1-historical-lookup");
  });

  it("stays on the backup, then fails back once the primary recovers", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T10:00:00Z"));

    primaryUp = false;
    expect((await searchServices("")).registryRole).toBe("backup");

    primaryUp = true;
    vi.setSystemTime(new Date("2026-12-03T10:00:05Z"));
    expect((await searchServices("")).registryRole).toBe("backup");

    vi.setSystemTime(new Date("2026-12-03T10:00:20Z"));
    expect((await searchServices("")).registryRole).toBe("primary");
  });

  it("passes the search term to the registry", async () => {
    await searchServices("stock lookup");
    expect(fetch).toHaveBeenCalledWith(
      `${PRIMARY}/services?q=stock%20lookup`,
      expect.objectContaining({ headers: { Accept: "application/json" } })
    );
  });

  it("reports a registry error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Registry overloaded" }, { status: 503 })));
    await expect(searchServices("")).rejects.toThrow("Registry overloaded");
  });
});

describe("service addressing", () => {
  it("picks the analysis form from the service id prefix", () => {
    expect(serviceKindOf("s1-historical-lookup")).toBe("historical");
    expect(serviceKindOf("S7")).toBe("movingAverage");
    expect(serviceKindOf("s9-unknown")).toBeNull();
  });

  it("resolves endpoints against the registered service URL", () => {
    expect(serviceEndpointUrl("http://localhost:5001", "/api/historical").href)
      .toBe("http://localhost:5001/api/historical");
    expect(serviceEndpointUrl("https://s1.example.com/stock/", "/api/historical").href)
      .toBe("https://s1.example.com/stock/api/historical");
  });
});
