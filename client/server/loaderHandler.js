import { randomUUID, timingSafeEqual } from "node:crypto";
import { selectTickerSymbols, TICKERS } from "../shared/tickerCatalog.js";

const API_VERSION_FALLBACK = "2025-07-10";
const JOB_RUN_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;
const ACTIONS = new Set(["seed", "load"]);

function getConfiguration(env) {
  const operatorToken = env.STOCKBRIDGE_OPERATOR_TOKEN;
  const configured = Boolean(
    operatorToken &&
      operatorToken.length >= 32 &&
      env.VERCEL_ENV === "production" &&
      env.IBMCLOUD_API_KEY &&
      env.CODE_ENGINE_REGION &&
      env.CODE_ENGINE_PROJECT_ID &&
      env.CODE_ENGINE_LOADER_JOB_NAME,
  );

  return {
    configured,
    liveAvailable: configured && env.LOADER_LIVE_ENABLED === "true",
    operatorToken,
    apiKey: env.IBMCLOUD_API_KEY,
    region: env.CODE_ENGINE_REGION,
    projectId: env.CODE_ENGINE_PROJECT_ID,
    jobName: env.CODE_ENGINE_LOADER_JOB_NAME,
    apiVersion: env.CODE_ENGINE_API_VERSION || API_VERSION_FALLBACK,
  };
}

function send(res, status, payload) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.status(status).json(payload);
}

function hasSameOrigin(req, { allowRefererFallback = false } = {}) {
  const host = req.headers.host;
  if (!host) return false;

  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const source = origin ?? (allowRefererFallback ? referer : undefined);
  if (!source) {
    return allowRefererFallback && req.headers["sec-fetch-site"] === "same-origin";
  }

  try {
    const originUrl = new URL(source);
    const forwardedProtocol = req.headers["x-forwarded-proto"];
    const expectedProtocol = typeof forwardedProtocol === "string"
      ? `${forwardedProtocol.split(",")[0].trim()}:`
      : "https:";
    return originUrl.host.toLowerCase() === host.toLowerCase() && originUrl.protocol === expectedProtocol;
  } catch {
    return false;
  }
}

function hasOperatorToken(req, expectedToken) {
  const authorization = req.headers.authorization;
  if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) return false;
  const provided = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(expectedToken);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function getIamToken(apiKey, fetchImpl) {
  const response = await fetchImpl("https://iam.cloud.ibm.com/identity/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "urn:ibm:params:oauth:grant-type:apikey",
      apikey: apiKey,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("IAM token request failed.");
  const data = await response.json();
  if (typeof data.access_token !== "string" || !data.access_token) {
    throw new Error("IAM response did not contain an access token.");
  }
  return data.access_token;
}

function apiUrl(config, path) {
  return `https://api.${config.region}.codeengine.cloud.ibm.com/v2/projects/${encodeURIComponent(config.projectId)}${path}?version=${encodeURIComponent(config.apiVersion)}`;
}

async function requestJobRun(config, path, init, fetchImpl) {
  const token = await getIamToken(config.apiKey, fetchImpl);
  const response = await fetchImpl(apiUrl(config, path), {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`Code Engine request failed with HTTP ${response.status}.`);
  }
  return response.json();
}

function publicRun(run) {
  const details = run.status_details ?? {};
  return {
    runName: run.name,
    jobName: run.job_name,
    status: run.status ?? "unknown",
    createdAt: run.created_at ?? null,
    startedAt: run.status_details?.start_time ?? null,
    completedAt: details.completion_time ?? null,
    instances: {
      succeeded: details.succeeded ?? 0,
      failed: details.failed ?? 0,
      running: details.running ?? 0,
      waiting: details.waiting ?? 0,
      pending: details.pending ?? 0,
      unknown: details.unknown ?? 0,
    },
  };
}

export async function handleLoaderRequest(req, res, {
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const config = getConfiguration(env);
  const method = req.method?.toUpperCase();

  if (method !== "GET" && method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { error: "Method not allowed." });
  }

  if (method === "GET" && !new URL(req.url ?? "/", `https://${req.headers.host ?? "localhost"}`).searchParams.has("name")) {
    return send(res, 200, {
      configured: config.configured,
      seedAvailable: config.configured,
      liveAvailable: config.liveAvailable,
      operatorAuthorizationRequired: true,
      tickers: TICKERS,
    });
  }

  if (!config.configured) {
    return send(res, 503, { error: "Production loader controls are not configured." });
  }
  if (!hasSameOrigin(req, { allowRefererFallback: method === "GET" })) {
    return send(res, 403, { error: "Request origin is not allowed." });
  }
  if (!hasOperatorToken(req, config.operatorToken)) {
    return send(res, 401, { error: "Operator authorization is required." });
  }

  try {
    if (method === "POST") {
      if (!req.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
        return send(res, 415, { error: "Content-Type must be application/json." });
      }

      let body;
      try {
        body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      } catch {
        return send(res, 400, { error: "A valid JSON request body is required." });
      }
      if (!body || typeof body !== "object" || !ACTIONS.has(body.action)) {
        return send(res, 400, { error: "Choose either the seed or load action." });
      }
      if (body.action === "load" && !config.liveAvailable) {
        return send(res, 503, {
          error: "Live Alpha Vantage loading is not enabled for this deployment.",
        });
      }
      if (
        (body.forceRefresh !== undefined &&
          typeof body.forceRefresh !== "boolean") ||
        (body.forceRefresh === true && body.action !== "load")
      ) {
        return send(res, 400, {
          error: "Force refresh is only available as a boolean for live loads.",
        });
      }
      let selectedTickers;
      try {
        selectedTickers = selectTickerSymbols(body.tickers);
      } catch (error) {
        return send(res, 400, {
          error:
            error instanceof Error
              ? error.message
              : "Choose one or more configured tickers.",
        });
      }

      const run = await requestJobRun(
        config,
        "/job_runs",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            job_name: config.jobName,
            name: `stockbridge-loader-${body.action}-${randomUUID().slice(0, 8)}`,
            run_commands: ["node", "src/index.js"],
            run_arguments: [
              body.action,
              ...(selectedTickers.length === TICKERS.length
                ? []
                : [selectedTickers.join(",")]),
              ...(body.forceRefresh === true ? ["--force"] : []),
            ],
            scale_array_spec: "0",
            scale_retry_limit: 0,
            scale_max_execution_time: 900,
          }),
        },
        fetchImpl,
      );

      if (typeof run.name !== "string" || !JOB_RUN_NAME_PATTERN.test(run.name)) {
        throw new Error("Code Engine returned an invalid job run name.");
      }
      return send(res, 202, { run: publicRun(run) });
    }

    if (method === "GET") {
      const requestUrl = new URL(req.url ?? "/", `https://${req.headers.host}`);
      const runName = requestUrl.searchParams.get("name");
      if (!runName || !JOB_RUN_NAME_PATTERN.test(runName)) {
        return send(res, 400, { error: "A valid job run name is required." });
      }

      const run = await requestJobRun(
        config,
        `/job_runs/${encodeURIComponent(runName)}`,
        { method: "GET" },
        fetchImpl,
      );
      return send(res, 200, { run: publicRun(run) });
    }

    return send(res, 405, { error: "Method not allowed." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The loader job request failed.";
    console.error("loader_job_request_failed", { message });
    return send(res, 502, { error: "The loader job request failed. Check the operator console and Code Engine status." });
  }
}
