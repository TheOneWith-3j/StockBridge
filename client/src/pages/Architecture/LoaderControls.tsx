import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import styles from "../../styles/Architecture.module.css";

type LoaderAction = "seed" | "load";
type TickerSelectionMode = "count" | "specific";

interface LoaderTicker {
  ticker: string;
  name: string;
  sector: string;
}

interface LoaderRun {
  runName: string;
  jobName: string;
  status: string;
  createdAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  instances: {
    succeeded: number;
    failed: number;
    running: number;
    waiting: number;
    pending: number;
    unknown: number;
  };
}

interface LoaderResponse {
  configured?: boolean;
  seedAvailable?: boolean;
  liveAvailable?: boolean;
  operatorAuthorizationRequired?: boolean;
  tickers?: LoaderTicker[];
  run?: LoaderRun;
  error?: string;
}

async function readJson(response: Response): Promise<LoaderResponse> {
  let payload: LoaderResponse;
  try {
    payload = (await response.json()) as LoaderResponse;
  } catch {
    throw new Error(
      "The loader control endpoint returned an invalid response.",
    );
  }
  if (!response.ok)
    throw new Error(
      payload.error ?? `Loader request failed (${response.status}).`,
    );
  return payload;
}

export function LoaderControls() {
  const [operatorToken, setOperatorToken] = useState("");
  const [activeRun, setActiveRun] = useState<LoaderRun | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedAction, setSelectedAction] = useState<LoaderAction>("seed");
  const [tickerSelectionMode, setTickerSelectionMode] =
    useState<TickerSelectionMode>("count");
  const [tickerCount, setTickerCount] = useState<number | null>(null);
  const [specificTickers, setSpecificTickers] = useState<string[] | null>(null);
  const [forceRefresh, setForceRefresh] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const availability = useQuery({
    queryKey: ["loader", "availability"],
    queryFn: async () => {
      const response = await fetch("/api/loader/run", {
        headers: { Accept: "application/json" },
      });
      return readJson(response);
    },
    retry: false,
    staleTime: Infinity,
  });

  const configured = availability.data?.configured === true;
  const seedAvailable = availability.data?.seedAvailable ?? configured;
  const liveAvailable = availability.data?.liveAvailable ?? configured;
  const operatorAuthorizationRequired =
    availability.data?.operatorAuthorizationRequired !== false;
  const tickers = availability.data?.tickers ?? [];
  const tickerSymbols = tickers.map(({ ticker }) => ticker);
  const count = Math.max(
    0,
    Math.min(tickerCount ?? tickers.length, tickers.length),
  );
  const selectedSpecificTickers = new Set(specificTickers ?? tickerSymbols);
  const selectedTickers =
    tickerSelectionMode === "count"
      ? tickers.slice(0, count).map(({ ticker }) => ticker)
      : tickers
          .filter(({ ticker }) => selectedSpecificTickers.has(ticker))
          .map(({ ticker }) => ticker);
  const selectedActionAvailable =
    selectedAction === "seed" ? seedAvailable : liveAvailable;
  const activeRunIsRunning =
    activeRun &&
    ["pending", "waiting", "queued", "running"].includes(
      activeRun.status.toLowerCase(),
    );

  async function startJob(action: LoaderAction) {
    const tickerDescription = `${selectedTickers.length} ticker(s): ${selectedTickers.join(", ")}`;
    const confirmation =
      action === "seed"
        ? `Load the CSV seed for ${tickerDescription} into the shared dataset?`
        : `Start an Alpha Vantage refresh for ${tickerDescription}?${forceRefresh ? " This bypasses the 12-hour recent-load skip and uses provider quota." : " Recently loaded tickers may be skipped."} Retries may add provider requests.`;
    if (!window.confirm(confirmation)) return;

    setIsStarting(true);
    setActionError(null);
    try {
      const response = await fetch("/api/loader/run", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...(operatorAuthorizationRequired
            ? { Authorization: `Bearer ${operatorToken}` }
            : {}),
        },
        body: JSON.stringify({
          action,
          tickers: selectedTickers,
          ...(action === "load" && forceRefresh ? { forceRefresh: true } : {}),
        }),
      });
      const payload = await readJson(response);
      if (!payload.run)
        throw new Error(
          "The loader control endpoint did not return a job run.",
        );
      setActiveRun(payload.run);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not start the loader job.",
      );
    } finally {
      setIsStarting(false);
    }
  }

  async function refreshRun() {
    if (!activeRun || (operatorAuthorizationRequired && !operatorToken)) return;
    setIsRefreshing(true);
    setActionError(null);
    try {
      const response = await fetch(
        `/api/loader/run?name=${encodeURIComponent(activeRun.runName)}`,
        {
          mode: "cors",
          headers: {
            Accept: "application/json",
            ...(operatorAuthorizationRequired
              ? { Authorization: `Bearer ${operatorToken}` }
              : {}),
          },
        },
      );
      const payload = await readJson(response);
      if (!payload.run)
        throw new Error(
          "The loader control endpoint did not return job status.",
        );
      setActiveRun(payload.run);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not refresh loader status.",
      );
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <article className={styles.detailCard}>
      <p className={styles.sectionEyebrow}>OPERATOR CONTROLS</p>
      <h2>Choose a data operation</h2>
      <p>
        Both operations write to the shared PostgreSQL dataset. Selecting a
        source does not replace existing rows or start a request.
      </p>

      {availability.isLoading && (
        <p className={styles.controlStatus}>
          Checking available data operations…
        </p>
      )}
      {availability.isError && (
        <p className={styles.controlNotice} role="status">
          Data operations are unavailable or the loader service could not be
          reached.
        </p>
      )}
      {!availability.isLoading && !availability.isError && !configured && (
        <p className={styles.controlNotice} role="status">
          The loader service is not configured. No data operation can be
          started.
        </p>
      )}

      {configured && (
        <div className={styles.loaderForm}>
          <div
            className={styles.sourceOptions}
            role="group"
            aria-label="Select data operation"
          >
            <button
              type="button"
              aria-pressed={selectedAction === "seed"}
              disabled={!seedAvailable}
              className={selectedAction === "seed" ? styles.selectedSource : ""}
              onClick={() => setSelectedAction("seed")}
            >
              CSV seed
            </button>
            <button
              type="button"
              aria-pressed={selectedAction === "load"}
              disabled={!liveAvailable}
              className={selectedAction === "load" ? styles.selectedSource : ""}
              onClick={() => setSelectedAction("load")}
            >
              Alpha Vantage
            </button>
          </div>
          {!liveAvailable && (
            <p className={styles.controlHint}>
              Live refresh is disabled until the Alpha Vantage key is configured
              on the loader service.
            </p>
          )}

          <div
            className={styles.sourceOptions}
            role="group"
            aria-label="Ticker selection mode"
          >
            <button
              type="button"
              aria-pressed={tickerSelectionMode === "count"}
              className={
                tickerSelectionMode === "count" ? styles.selectedSource : ""
              }
              onClick={() => setTickerSelectionMode("count")}
            >
              First N tickers
            </button>
            <button
              type="button"
              aria-pressed={tickerSelectionMode === "specific"}
              className={
                tickerSelectionMode === "specific" ? styles.selectedSource : ""
              }
              onClick={() => setTickerSelectionMode("specific")}
            >
              Choose specific tickers
            </button>
          </div>

          {tickerSelectionMode === "count" ? (
            <div className={styles.tickerCountControl}>
              <label htmlFor="loader-ticker-count">Number of tickers</label>
              <input
                id="loader-ticker-count"
                type="number"
                min={1}
                max={tickers.length}
                step={1}
                value={count}
                disabled={tickers.length === 0}
                onChange={(event) => setTickerCount(Number(event.target.value))}
              />
              <p className={styles.controlHint}>
                Uses the first N tickers in the configured list.
              </p>
            </div>
          ) : (
            <div className={styles.tickerPicker}>
              <div className={styles.tickerPickerHeading}>
                <strong>Choose tickers</strong>
                <div className={styles.tickerPickerActions}>
                  <button
                    type="button"
                    onClick={() => setSpecificTickers(tickerSymbols)}
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpecificTickers([])}
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className={styles.tickerList}>
                {tickers.map(({ ticker, name }) => (
                  <label key={ticker} className={styles.tickerOption}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${ticker}`}
                      checked={selectedSpecificTickers.has(ticker)}
                      onChange={() =>
                        setSpecificTickers((current) => {
                          const next = new Set(current ?? tickerSymbols);
                          if (next.has(ticker)) next.delete(ticker);
                          else next.add(ticker);
                          return tickerSymbols.filter((symbol) =>
                            next.has(symbol),
                          );
                        })
                      }
                    />
                    <span>
                      <strong>{ticker}</strong>
                      <small>{name}</small>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <p className={styles.controlHint} aria-live="polite">
            {selectedTickers.length} of {tickers.length} tickers selected. CSV
            seed loads the available history; live refresh fetches recent data.
          </p>

          {operatorAuthorizationRequired && (
            <>
              <label htmlFor="loader-operator-token">
                Operator access code
              </label>
              <input
                id="loader-operator-token"
                type="password"
                autoComplete="off"
                value={operatorToken}
                onChange={(event) => setOperatorToken(event.target.value)}
                placeholder="Enter operator access code"
              />
              <p className={styles.controlHint}>
                Used for this browser session only; it is not saved.
              </p>
            </>
          )}

          <button
            type="button"
            className={
              selectedAction === "load"
                ? styles.runLiveButton
                : styles.runSeedButton
            }
            disabled={
              !selectedActionAvailable ||
              selectedTickers.length === 0 ||
              isStarting ||
              Boolean(activeRunIsRunning) ||
              (operatorAuthorizationRequired && !operatorToken)
            }
            onClick={() => void startJob(selectedAction)}
          >
            {isStarting
              ? "Starting…"
              : selectedAction === "seed"
                ? "Load CSV seed"
                : "Refresh from Alpha Vantage"}
          </button>
          {selectedAction === "load" && liveAvailable && (
            <>
              <label className={styles.forceRefreshOption}>
                <input
                  type="checkbox"
                  checked={forceRefresh}
                  onChange={(event) => setForceRefresh(event.target.checked)}
                />
                <span>Refresh even if recently loaded</span>
              </label>
              <p className={styles.loadCaution}>
                A refresh may make up to {selectedTickers.length} provider
                requests, plus retries. The checkbox bypasses the 12-hour
                recent-load skip; provider quotas and run-lock protections
                still apply.
              </p>
            </>
          )}
        </div>
      )}

      {activeRun && (
        <div className={styles.runStatus} aria-live="polite">
          <div className={styles.runStatusHeading}>
            <strong>Job run: {activeRun.status}</strong>
            <button
              type="button"
              disabled={
                isRefreshing ||
                (operatorAuthorizationRequired && !operatorToken)
              }
              onClick={() => void refreshRun()}
            >
              {isRefreshing ? "Refreshing…" : "Refresh status"}
            </button>
          </div>
          <span>
            {activeRun.runName} · created{" "}
            {activeRun.createdAt
              ? new Date(activeRun.createdAt).toLocaleString()
              : "time unavailable"}
          </span>
          <span>
            Instances: {activeRun.instances.running} running ·{" "}
            {activeRun.instances.succeeded} succeeded ·{" "}
            {activeRun.instances.failed} failed
          </span>
          {["succeeded", "completed", "failed", "cancelled"].includes(
            activeRun.status.toLowerCase(),
          ) && (
            <span>
              Loader run records and validation results are persisted with the
              dataset.
            </span>
          )}
        </div>
      )}

      {actionError && (
        <p className={styles.controlError} role="alert">
          {actionError}
        </p>
      )}
    </article>
  );
}
