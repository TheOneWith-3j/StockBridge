import { describe, expect, it, vi } from "vitest";
import { handleLoaderRequest } from "../../server/loaderHandler.js";
import { TICKERS } from "../../shared/tickerCatalog.js";

const configuredEnv = {
  VERCEL_ENV: "production",
  STOCKBRIDGE_OPERATOR_TOKEN: "a".repeat(40),
  IBMCLOUD_API_KEY: "ibm-api-key",
  CODE_ENGINE_REGION: "ca-tor",
  CODE_ENGINE_PROJECT_ID: "project-id",
  CODE_ENGINE_LOADER_JOB_NAME: "stockbridge-data-loader",
  LOADER_LIVE_ENABLED: "true",
};

function createResponse() {
  return {
    statusCode: 200,
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };
}

function createRequest(method, {
  url = "/api/loader/run",
  body,
  token,
  origin = "https://demo.example",
  referer,
  fetchSite,
} = {}) {
  return {
    method,
    url,
    body,
    headers: {
      host: "demo.example",
      ...(origin ? { origin } : {}),
      ...(referer ? { referer } : {}),
      ...(fetchSite ? { "sec-fetch-site": fetchSite } : {}),
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  };
}

function createFetchForRun(run) {
  return vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: "ibm-access-token" }))
    .mockResolvedValueOnce(Response.json(run, { status: 201 }));
}

describe("production loader job API", () => {
  it("reports unconfigured without exposing configuration details", async () => {
    const res = createResponse();
    await handleLoaderRequest(createRequest("GET"), res, { env: {}, fetchImpl: vi.fn() });
    expect(res.payload).toEqual({
      configured: false,
      seedAvailable: false,
      liveAvailable: false,
      operatorAuthorizationRequired: true,
      tickers: TICKERS,
    });
  });

  it("keeps loader controls disabled outside the production Vercel environment", async () => {
    const res = createResponse();
    await handleLoaderRequest(createRequest("GET"), res, {
      env: { ...configuredEnv, VERCEL_ENV: "preview" },
      fetchImpl: vi.fn(),
    });
    expect(res.payload).toEqual({
      configured: false,
      seedAvailable: false,
      liveAvailable: false,
      operatorAuthorizationRequired: true,
      tickers: TICKERS,
    });
  });

  it("reports and enforces the production live-loader kill switch", async () => {
    const disabledEnv = { ...configuredEnv, LOADER_LIVE_ENABLED: "false" };
    const availability = createResponse();
    await handleLoaderRequest(createRequest("GET"), availability, {
      env: disabledEnv,
      fetchImpl: vi.fn(),
    });
    expect(availability.payload).toMatchObject({
      configured: true,
      seedAvailable: true,
      liveAvailable: false,
    });

    const fetchImpl = vi.fn();
    const response = createResponse();
    await handleLoaderRequest(
      createRequest("POST", {
        body: { action: "load", tickers: ["AAPL"] },
        token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN,
      }),
      response,
      { env: disabledEnv, fetchImpl },
    );
    expect(response.statusCode).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("requires a same-origin operator token before launching a job", async () => {
    const res = createResponse();
    const fetchImpl = vi.fn();
    await handleLoaderRequest(createRequest("POST", { body: { action: "seed" } }), res, {
      env: configuredEnv,
      fetchImpl,
    });
    expect(res.statusCode).toBe(401);
    expect(fetchImpl).not.toHaveBeenCalled();

    const crossOriginResponse = createResponse();
    await handleLoaderRequest(
      createRequest("POST", { body: { action: "seed" }, token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN, origin: "https://attacker.example" }),
      crossOriginResponse,
      { env: configuredEnv, fetchImpl },
    );
    expect(crossOriginResponse.statusCode).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();

    const insecureOriginResponse = createResponse();
    await handleLoaderRequest(
      createRequest("POST", { body: { action: "seed" }, token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN, origin: "http://demo.example" }),
      insecureOriginResponse,
      { env: configuredEnv, fetchImpl },
    );
    expect(insecureOriginResponse.statusCode).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("only starts the fixed one-instance seed or load command", async () => {
    const run = { name: "stockbridge-loader-seed-a1b2c3d4", job_name: "stockbridge-data-loader", status: "pending" };
    const fetchImpl = createFetchForRun(run);
    const res = createResponse();
    await handleLoaderRequest(
      createRequest("POST", { body: { action: "seed", command: "rm -rf /" }, token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN }),
      res,
      { env: configuredEnv, fetchImpl },
    );

    expect(res.statusCode).toBe(202);
    expect(res.payload.run.runName).toBe(run.name);
    const [, jobRequest] = fetchImpl.mock.calls;
    expect(jobRequest[0]).toBe("https://api.ca-tor.codeengine.cloud.ibm.com/v2/projects/project-id/job_runs?version=2025-07-10");
    const payload = JSON.parse(jobRequest[1].body);
    expect(payload).toMatchObject({
      job_name: "stockbridge-data-loader",
      run_commands: ["node", "src/index.js"],
      run_arguments: ["seed"],
      scale_array_spec: "0",
      scale_retry_limit: 0,
    });
    expect(payload.run_arguments).not.toContain("rm -rf /");
  });

  it("passes selected tickers as a validated loader argument", async () => {
    const run = { name: "stockbridge-loader-load-a1b2c3d4", job_name: "stockbridge-data-loader", status: "pending" };
    const fetchImpl = createFetchForRun(run);
    const res = createResponse();
    await handleLoaderRequest(
      createRequest("POST", {
        body: { action: "load", tickers: ["MSFT", "AAPL"] },
        token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN,
      }),
      res,
      { env: configuredEnv, fetchImpl },
    );

    expect(res.statusCode).toBe(202);
    const [, jobRequest] = fetchImpl.mock.calls;
    expect(JSON.parse(jobRequest[1].body).run_arguments).toEqual([
      "load",
      "AAPL,MSFT",
    ]);
  });

  it("adds the explicit force flag to a selected Code Engine load", async () => {
    const run = { name: "stockbridge-loader-load-a1b2c3d4", job_name: "stockbridge-data-loader", status: "pending" };
    const fetchImpl = createFetchForRun(run);
    const res = createResponse();
    await handleLoaderRequest(
      createRequest("POST", {
        body: { action: "load", tickers: ["AAPL"], forceRefresh: true },
        token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN,
      }),
      res,
      { env: configuredEnv, fetchImpl },
    );

    expect(res.statusCode).toBe(202);
    const [, jobRequest] = fetchImpl.mock.calls;
    expect(JSON.parse(jobRequest[1].body).run_arguments).toEqual([
      "load",
      "AAPL",
      "--force",
    ]);
  });

  it("rejects arbitrary actions and reports only bounded job status fields", async () => {
    const invalidResponse = createResponse();
    const unusedFetch = vi.fn();
    await handleLoaderRequest(
      createRequest("POST", { body: { action: "arbitrary" }, token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN }),
      invalidResponse,
      { env: configuredEnv, fetchImpl: unusedFetch },
    );
    expect(invalidResponse.statusCode).toBe(400);
    expect(unusedFetch).not.toHaveBeenCalled();

    const invalidTickersResponse = createResponse();
    await handleLoaderRequest(
      createRequest("POST", {
        body: { action: "seed", tickers: ["NOT-A-TICKER"] },
        token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN,
      }),
      invalidTickersResponse,
      { env: configuredEnv, fetchImpl: unusedFetch },
    );
    expect(invalidTickersResponse.statusCode).toBe(400);
    expect(unusedFetch).not.toHaveBeenCalled();

    const invalidForceResponse = createResponse();
    await handleLoaderRequest(
      createRequest("POST", {
        body: { action: "seed", forceRefresh: true },
        token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN,
      }),
      invalidForceResponse,
      { env: configuredEnv, fetchImpl: unusedFetch },
    );
    expect(invalidForceResponse.statusCode).toBe(400);
    expect(unusedFetch).not.toHaveBeenCalled();

    const runStatus = {
      name: "stockbridge-loader-load-1234abcd",
      job_name: "stockbridge-data-loader",
      status: "running",
      created_at: "2026-12-01T10:00:00Z",
      status_details: { running: 1, succeeded: 0, failed: 0, internal_secret: "must-not-return" },
      secret: "must-not-return",
    };
    const fetchImpl = createFetchForRun(runStatus);
    const statusResponse = createResponse();
    await handleLoaderRequest(
      createRequest("GET", { url: `/api/loader/run?name=${runStatus.name}`, token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN }),
      statusResponse,
      { env: configuredEnv, fetchImpl },
    );
    expect(statusResponse.payload.run).toEqual({
      runName: runStatus.name,
      jobName: runStatus.job_name,
      status: "running",
      createdAt: runStatus.created_at,
      startedAt: null,
      completedAt: null,
      instances: { succeeded: 0, failed: 0, running: 1, waiting: 0, pending: 0, unknown: 0 },
    });
    expect(JSON.stringify(statusResponse.payload)).not.toContain("must-not-return");
  });

  it("allows same-origin status polling when the browser omits Origin", async () => {
    const runStatus = {
      name: "stockbridge-loader-seed-a1b2c3d4",
      job_name: "stockbridge-data-loader",
      status: "running",
    };
    const fetchImpl = createFetchForRun(runStatus);
    const response = createResponse();
    await handleLoaderRequest(
      createRequest("GET", {
        url: `/api/loader/run?name=${runStatus.name}`,
        token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN,
        origin: null,
        referer: "https://demo.example/",
      }),
      response,
      { env: configuredEnv, fetchImpl },
    );

    expect(response.statusCode).toBe(200);
    expect(response.payload.run.status).toBe("running");
  });

  it("still rejects cross-origin status polling without Origin", async () => {
    const fetchImpl = vi.fn();
    const response = createResponse();
    await handleLoaderRequest(
      createRequest("GET", {
        url: "/api/loader/run?name=stockbridge-loader-seed-a1b2c3d4",
        token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN,
        origin: null,
        referer: "https://attacker.example/",
      }),
      response,
      { env: configuredEnv, fetchImpl },
    );

    expect(response.statusCode).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("still requires the operator token for status polling without Origin", async () => {
    const fetchImpl = vi.fn();
    const response = createResponse();
    await handleLoaderRequest(
      createRequest("GET", {
        url: "/api/loader/run?name=stockbridge-loader-seed-a1b2c3d4",
        origin: null,
        referer: "https://demo.example/",
      }),
      response,
      { env: configuredEnv, fetchImpl },
    );

    expect(response.statusCode).toBe(401);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("allows same-origin status polling using Fetch Metadata when Referer is absent", async () => {
    const runStatus = {
      name: "stockbridge-loader-seed-a1b2c3d4",
      job_name: "stockbridge-data-loader",
      status: "running",
    };
    const fetchImpl = createFetchForRun(runStatus);
    const response = createResponse();
    await handleLoaderRequest(
      createRequest("GET", {
        url: `/api/loader/run?name=${runStatus.name}`,
        token: configuredEnv.STOCKBRIDGE_OPERATOR_TOKEN,
        origin: null,
        fetchSite: "same-origin",
      }),
      response,
      { env: configuredEnv, fetchImpl },
    );

    expect(response.statusCode).toBe(200);
    expect(response.payload.run.status).toBe("running");
  });
});
