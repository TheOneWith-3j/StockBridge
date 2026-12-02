import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { createLoaderControlServer } from "../../src/control-server.js";
import { loadTickers } from "../../src/config.js";

async function withServer(options, run) {
  const server = createLoaderControlServer(options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  try {
    await run({ origin, fetch: globalThis.fetch });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

function localRequest(origin, path = "/api/loader/run", init = {}) {
  return fetch(`${origin}${path}`, {
    ...init,
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
}

test("local controls expose only configured data actions and do not disclose secrets", async () => {
  const secret = "alpha-vantage-secret";
  await withServer({
    env: {
      LOADER_CONTROL_MODE: "local",
      DB_USER_RW: "stock_writer",
      DB_PASSWORD_RW: "database-secret",
      ALPHA_VANTAGE_API_KEY: secret,
    },
  }, async ({ origin }) => {
    const response = await localRequest(origin);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      configured: true,
      seedAvailable: true,
      liveAvailable: true,
      operatorAuthorizationRequired: false,
      tickers: loadTickers().map(({ ticker, name, sector }) => ({
        ticker,
        name,
        sector,
      })),
    });
    assert.equal(response.headers.get("cache-control"), "no-store");
  });
});

test("local seed starts the fixed loader command and returns its status", async () => {
  const child = new EventEmitter();
  let spawnArgs;
  await withServer({
    env: {
      LOADER_CONTROL_MODE: "local",
      DB_USER_RW: "stock_writer",
      DB_PASSWORD_RW: "database-secret",
    },
    spawnProcess: (...args) => {
      spawnArgs = args;
      return child;
    },
  }, async ({ origin }) => {
    const response = await localRequest(origin, "/api/loader/run", {
      method: "POST",
      body: JSON.stringify({ action: "seed", command: "untrusted" }),
    });
    assert.equal(response.status, 202);
    const { run } = await response.json();
    assert.equal(run.status, "running");
    assert.match(run.runName, /^stockbridge-loader-seed-[a-f0-9]{8}$/);
    assert.deepEqual(spawnArgs[1], ["src/index.js", "seed"]);
    assert.equal(spawnArgs[2].env.ALPHA_VANTAGE_API_KEY, undefined);

    const duplicate = await localRequest(origin, "/api/loader/run", {
      method: "POST",
      body: JSON.stringify({ action: "seed" }),
    });
    assert.equal(duplicate.status, 409);

    child.emit("exit", 0);
    const status = await localRequest(origin, `/api/loader/run?name=${run.runName}`);
    assert.equal((await status.json()).run.status, "succeeded");
  });
});

test("local loader runs forward only valid selected tickers", async () => {
  const child = new EventEmitter();
  let spawnArgs;
  await withServer({
    env: {
      LOADER_CONTROL_MODE: "local",
      DB_USER_RW: "stock_writer",
      DB_PASSWORD_RW: "database-secret",
    },
    spawnProcess: (...args) => {
      spawnArgs = args;
      return child;
    },
  }, async ({ origin }) => {
    const response = await localRequest(origin, "/api/loader/run", {
      method: "POST",
      body: JSON.stringify({ action: "seed", tickers: ["MSFT", "AAPL"] }),
    });
    assert.equal(response.status, 202);
    assert.deepEqual(spawnArgs[1], ["src/index.js", "seed", "AAPL,MSFT"]);
    child.emit("exit", 0);
  });
});

test("local loader rejects unknown and empty ticker selections", async () => {
  let spawnCalled = false;
  await withServer({
    env: {
      LOADER_CONTROL_MODE: "local",
      DB_USER_RW: "stock_writer",
      DB_PASSWORD_RW: "database-secret",
    },
    spawnProcess: () => {
      spawnCalled = true;
      return new EventEmitter();
    },
  }, async ({ origin }) => {
    for (const body of [
      { action: "seed", tickers: ["NOT-A-TICKER"] },
      { action: "seed", tickers: [] },
      { action: "seed", forceRefresh: true },
    ]) {
      const response = await localRequest(origin, "/api/loader/run", {
        method: "POST",
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400);
    }
    assert.equal(spawnCalled, false);
  });
});

test("local force refresh forwards the explicit flag to the loader", async () => {
  const child = new EventEmitter();
  let spawnArgs;
  await withServer({
    env: {
      LOADER_CONTROL_MODE: "local",
      DB_USER_RW: "stock_writer",
      DB_PASSWORD_RW: "database-secret",
      ALPHA_VANTAGE_API_KEY: "alpha-vantage-secret",
    },
    spawnProcess: (...args) => {
      spawnArgs = args;
      return child;
    },
  }, async ({ origin }) => {
    const response = await localRequest(origin, "/api/loader/run", {
      method: "POST",
      body: JSON.stringify({
        action: "load",
        tickers: ["AAPL"],
        forceRefresh: true,
      }),
    });
    assert.equal(response.status, 202);
    assert.deepEqual(spawnArgs[1], ["src/index.js", "load", "AAPL", "--force"]);
    child.emit("exit", 0);
  });
});

test("local live loading is rejected when the provider key is absent", async () => {
  let spawnCalled = false;
  await withServer({
    env: { LOADER_CONTROL_MODE: "local", DB_USER_RW: "stock_writer", DB_PASSWORD_RW: "database-secret" },
    spawnProcess: () => {
      spawnCalled = true;
      return new EventEmitter();
    },
  }, async ({ origin }) => {
    const response = await localRequest(origin, "/api/loader/run", {
      method: "POST",
      body: JSON.stringify({ action: "load" }),
    });
    assert.equal(response.status, 503);
    assert.equal(spawnCalled, false);
  });
});

test("Code Engine mode requires operator auth and starts only allowlisted runs", async () => {
  const operatorToken = "operator-token-that-is-at-least-thirty-two-characters";
  const env = {
    LOADER_CONTROL_MODE: "code-engine",
    STOCKBRIDGE_OPERATOR_TOKEN: operatorToken,
    IBMCLOUD_API_KEY: "ibm-api-key",
    CODE_ENGINE_REGION: "ca-tor",
    CODE_ENGINE_PROJECT_ID: "project-id",
    CODE_ENGINE_LOADER_JOB_NAME: "stockbridge-data-loader",
    LOADER_LIVE_ENABLED: "true",
  };
  const fetchCalls = [];
  const fetchImpl = async (url, init) => {
    fetchCalls.push({ url: String(url), init });
    if (fetchCalls.length === 1) return Response.json({ access_token: "ibm-access-token" });
    return Response.json({
      name: "stockbridge-loader-seed-a1b2c3d4",
      job_name: "stockbridge-data-loader",
      status: "pending",
    }, { status: 201 });
  };

  await withServer({ env, fetchImpl }, async ({ origin }) => {
    const availability = await localRequest(origin);
    const availabilityData = await availability.json();
    assert.deepEqual(availabilityData, {
      configured: true,
      seedAvailable: true,
      liveAvailable: true,
      operatorAuthorizationRequired: true,
      tickers: loadTickers().map(({ ticker, name, sector }) => ({
        ticker,
        name,
        sector,
      })),
    });
    assert.equal(JSON.stringify(availabilityData).includes(env.IBMCLOUD_API_KEY), false);

    const unauthorized = await localRequest(origin, "/api/loader/run", {
      method: "POST",
      body: JSON.stringify({ action: "seed" }),
    });
    assert.equal(unauthorized.status, 401);
    assert.equal(fetchCalls.length, 0);

    const response = await localRequest(origin, "/api/loader/run", {
      method: "POST",
      headers: { Authorization: `Bearer ${operatorToken}` },
      body: JSON.stringify({ action: "seed", command: "untrusted" }),
    });
    assert.equal(response.status, 202);
    const payload = JSON.parse(fetchCalls[1].init.body);
    assert.deepEqual(payload.run_arguments, ["seed"]);
    assert.deepEqual(payload.run_commands, ["node", "src/index.js"]);
    assert.equal(fetchCalls[1].url, "https://api.ca-tor.codeengine.cloud.ibm.com/v2/projects/project-id/job_runs?version=2025-07-10");
  });
});

test("cross-origin actions are rejected before starting a local process", async () => {
  let spawnCalled = false;
  await withServer({
    env: { LOADER_CONTROL_MODE: "local", DB_USER_RW: "stock_writer", DB_PASSWORD_RW: "database-secret" },
    spawnProcess: () => {
      spawnCalled = true;
      return new EventEmitter();
    },
  }, async ({ origin }) => {
    const response = await localRequest(origin, "/api/loader/run", {
      method: "POST",
      headers: { Origin: "https://attacker.example" },
      body: JSON.stringify({ action: "seed" }),
    });
    assert.equal(response.status, 403);
    assert.equal(spawnCalled, false);
  });
});
