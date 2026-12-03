import { randomUUID, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { loadTickers, LOADER_ROOT, selectTickers } from "./config.js";

const API_VERSION_FALLBACK = "2025-07-10";
const JOB_RUN_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;
const ACTIONS = new Set(["seed", "load"]);
const runs = new Map();

function getConfiguration(env) {
  const mode = env.LOADER_CONTROL_MODE ?? "local";
  const operatorToken =
    env.STOCKBRIDGE_OPERATOR_TOKEN || env.LOADER_OPERATOR_TOKEN;
  const hasDatabaseCredentials = Boolean(env.DB_USER_RW && env.DB_PASSWORD_RW);
  const configured =
    mode === "code-engine"
      ? Boolean(
          operatorToken &&
          operatorToken.length >= 32 &&
          env.IBMCLOUD_API_KEY &&
          env.CODE_ENGINE_REGION &&
          env.CODE_ENGINE_PROJECT_ID &&
          env.CODE_ENGINE_LOADER_JOB_NAME,
        )
      : mode === "local" && hasDatabaseCredentials;

  return {
    mode,
    configured,
    seedAvailable: configured,
    liveAvailable:
      configured &&
      (mode === "code-engine"
        ? env.LOADER_LIVE_ENABLED === "true"
        : Boolean(env.ALPHA_VANTAGE_API_KEY)),
    operatorAuthorizationRequired:
      mode === "code-engine" || Boolean(operatorToken),
    operatorToken,
    apiKey: env.IBMCLOUD_API_KEY,
    region: env.CODE_ENGINE_REGION,
    projectId: env.CODE_ENGINE_PROJECT_ID,
    jobName: env.CODE_ENGINE_LOADER_JOB_NAME,
    apiVersion: env.CODE_ENGINE_API_VERSION || API_VERSION_FALLBACK,
  };
}

function send(res, status, payload) {
  res.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(payload));
}

function hasSameOrigin(req) {
  const host = req.headers["x-forwarded-host"] ?? req.headers.host;
  if (!host) return false;

  const forwardedProtocol = req.headers["x-forwarded-proto"];
  const expectedProtocol =
    typeof forwardedProtocol === "string"
      ? `${forwardedProtocol.split(",")[0].trim()}:`
      : null;

  const matchesHostAndProtocol = (urlString) => {
    try {
      const parsed = new URL(urlString);
      const protocolMatches = expectedProtocol
        ? parsed.protocol === expectedProtocol
        : true;
      return (
        parsed.host.toLowerCase() === host.toLowerCase() && protocolMatches
      );
    } catch {
      return false;
    }
  };

  if (req.headers.origin) {
    return matchesHostAndProtocol(req.headers.origin);
  }

  // Browsers omit Origin on same-origin GET/HEAD requests; check Referer or Sec-Fetch-Site
  const method = req.method?.toUpperCase();
  if (method === "GET" || method === "HEAD") {
    if (req.headers.referer) {
      return matchesHostAndProtocol(req.headers.referer);
    }
    return req.headers["sec-fetch-site"] === "same-origin";
  }

  return false;
}

function hasOperatorToken(req, expectedToken) {
  if (!expectedToken) return true;
  const authorization = req.headers.authorization;
  if (typeof authorization !== "string" || !authorization.startsWith("Bearer "))
    return false;
  const provided = Buffer.from(authorization.slice(7));
  const expected = Buffer.from(expectedToken);
  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  );
}

function publicRun(run) {
  return {
    runName: run.name,
    jobName: run.jobName,
    status: run.status,
    createdAt: run.createdAt,
    startedAt: run.startedAt ?? null,
    completedAt: run.completedAt ?? null,
    instances: run.instances ?? {
      succeeded: run.status === "succeeded" ? 1 : 0,
      failed: run.status === "failed" ? 1 : 0,
      running: run.status === "running" ? 1 : 0,
      waiting: 0,
      pending: 0,
      unknown: 0,
    },
  };
}

function rememberRun(run) {
  runs.set(run.name, run);
  while (runs.size > 100) {
    const oldestCompletedRun = [...runs].find(
      ([, value]) => value.status !== "running",
    );
    if (!oldestCompletedRun) break;
    runs.delete(oldestCompletedRun[0]);
  }
}

async function getIamToken(apiKey, fetchImpl) {
  const response = await fetchImpl("https://iam.cloud.ibm.com/identity/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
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
  if (!response.ok)
    throw new Error(`Code Engine request failed with HTTP ${response.status}.`);
  return response.json();
}

function startLocalRun(action, config, env, spawnProcess, tickerArgument, forceRefresh) {
  const run = {
    name: `stockbridge-loader-${action}-${randomUUID().slice(0, 8)}`,
    jobName: "local-data-loader",
    status: "running",
    createdAt: new Date().toISOString(),
    startedAt: new Date().toISOString(),
  };
  rememberRun(run);

  const args = ["src/index.js", action];
  if (tickerArgument) args.push(tickerArgument);
  if (forceRefresh) args.push("--force");
  const child = spawnProcess(process.execPath, args, {
    cwd: LOADER_ROOT,
    env,
    stdio: ["ignore", "inherit", "inherit"],
  });
  child.once("error", () => {
    run.status = "failed";
    run.completedAt = new Date().toISOString();
    console.error("loader_local_run_failed", { runName: run.name });
  });
  child.once("exit", (code) => {
    run.status = code === 0 ? "succeeded" : "failed";
    run.completedAt = new Date().toISOString();
    if (code !== 0)
      console.error("loader_local_run_failed", {
        runName: run.name,
        exitCode: code,
      });
  });
  return run;
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16_384) throw new Error("Request body is too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createLoaderControlServer({
  env = process.env,
  fetchImpl = fetch,
  spawnProcess = spawn,
} = {}) {
  const availableTickers = loadTickers();
  return createServer(async (req, res) => {
    const config = getConfiguration(env);
    const method = req.method?.toUpperCase();
    const requestUrl = new URL(
      req.url ?? "/",
      `http://${req.headers.host ?? "localhost"}`,
    );
    const isRunStatusRequest = requestUrl.searchParams.has("name");

    if (requestUrl.pathname !== "/api/loader/run") {
      return send(res, 404, { error: "Not found." });
    }
    if (method !== "GET" && method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return send(res, 405, { error: "Method not allowed." });
    }
    if (method === "GET" && !isRunStatusRequest) {
      return send(res, 200, {
        configured: config.configured,
        seedAvailable: config.seedAvailable,
        liveAvailable: config.liveAvailable,
        operatorAuthorizationRequired: config.operatorAuthorizationRequired,
        tickers: availableTickers.map(({ ticker, name, sector }) => ({
          ticker,
          name,
          sector,
        })),
      });
    }
    if (!config.configured) {
      return send(res, 503, {
        error: "Loader controls are not configured for this deployment.",
      });
    }
    if (!hasSameOrigin(req)) {
      return send(res, 403, { error: "Request origin is not allowed." });
    }
    if (!hasOperatorToken(req, config.operatorToken)) {
      return send(res, 401, { error: "Operator authorization is required." });
    }

    try {
      if (method === "POST") {
        if (
          !req.headers["content-type"]
            ?.toLowerCase()
            .startsWith("application/json")
        ) {
          return send(res, 415, {
            error: "Content-Type must be application/json.",
          });
        }
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return send(res, 400, {
            error: "A valid JSON request body is required.",
          });
        }
        if (!body || typeof body !== "object" || !ACTIONS.has(body.action)) {
          return send(res, 400, {
            error: "Choose either the seed or load action.",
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
          selectedTickers = selectTickers(availableTickers, body.tickers).map(
            ({ ticker }) => ticker,
          );
        } catch (error) {
          return send(res, 400, {
            error:
              error instanceof Error
                ? error.message
                : "Choose one or more configured tickers.",
          });
        }
        if (body.action === "load" && !config.liveAvailable) {
          return send(res, 503, {
            error: "Live Alpha Vantage loading is not configured.",
          });
        }

        if (config.mode === "local") {
          if ([...runs.values()].some((run) => run.status === "running")) {
            return send(res, 409, {
              error: "A local loader run is already in progress.",
            });
          }
          const tickerArgument =
            selectedTickers.length === availableTickers.length
              ? undefined
              : selectedTickers.join(",");
          const run = startLocalRun(
            body.action,
            config,
            env,
            spawnProcess,
            tickerArgument,
            body.forceRefresh === true,
          );
          return send(res, 202, { run: publicRun(run) });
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
              run_arguments:
                [
                  body.action,
                  ...(selectedTickers.length === availableTickers.length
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
        if (
          typeof run.name !== "string" ||
          !JOB_RUN_NAME_PATTERN.test(run.name)
        ) {
          throw new Error("Code Engine returned an invalid job run name.");
        }
        return send(res, 202, {
          run: publicRun({
            name: run.name,
            jobName: run.job_name,
            status: run.status ?? "pending",
            createdAt: run.created_at ?? null,
            startedAt: run.status_details?.start_time ?? null,
            completedAt: run.status_details?.completion_time ?? null,
            instances: {
              succeeded: run.status_details?.succeeded ?? 0,
              failed: run.status_details?.failed ?? 0,
              running: run.status_details?.running ?? 0,
              waiting: run.status_details?.waiting ?? 0,
              pending: run.status_details?.pending ?? 0,
              unknown: run.status_details?.unknown ?? 0,
            },
          }),
        });
      }

      const runName = requestUrl.searchParams.get("name");
      if (!runName || !JOB_RUN_NAME_PATTERN.test(runName)) {
        return send(res, 400, { error: "A valid job run name is required." });
      }
      if (config.mode === "local") {
        const run = runs.get(runName);
        if (!run)
          return send(res, 404, {
            error: "Loader run was not found on this instance.",
          });
        return send(res, 200, { run: publicRun(run) });
      }

      const run = await requestJobRun(
        config,
        `/job_runs/${encodeURIComponent(runName)}`,
        { method: "GET" },
        fetchImpl,
      );
      return send(res, 200, {
        run: publicRun({
          name: run.name,
          jobName: run.job_name,
          status: run.status ?? "unknown",
          createdAt: run.created_at ?? null,
          startedAt: run.status_details?.start_time ?? null,
          completedAt: run.status_details?.completion_time ?? null,
          instances: {
            succeeded: run.status_details?.succeeded ?? 0,
            failed: run.status_details?.failed ?? 0,
            running: run.status_details?.running ?? 0,
            waiting: run.status_details?.waiting ?? 0,
            pending: run.status_details?.pending ?? 0,
            unknown: run.status_details?.unknown ?? 0,
          },
        }),
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "The loader job request failed.";
      console.error("loader_job_request_failed", { message });
      return send(res, 502, {
        error:
          "The loader job request failed. Check the loader service status.",
      });
    }
  });
}

if (
  process.argv[1] &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href
) {
  const server = createLoaderControlServer();
  const port = Number(process.env.PORT ?? 5008);
  server.listen(port, process.env.HOST ?? "0.0.0.0", () => {
    console.log(`loader_control_listening port=${port}`);
  });
}
