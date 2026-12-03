import { useState } from "react";
import { Link } from "react-router-dom";
import { useCatalogController } from "../Catalog/CatalogController";
import { LoaderControls } from "./LoaderControls";
import styles from "../../styles/Architecture.module.css";

type DemoStep = "discovery" | "analysis" | "failover";

const demoSteps: Array<{ id: DemoStep; number: string; label: string }> = [
  { id: "discovery", number: "01", label: "Discover" },
  { id: "analysis", number: "02", label: "Analyze" },
  { id: "failover", number: "03", label: "Fail over" },
];

const demoCopy: Record<DemoStep, { title: string; description: string }> = {
  discovery: {
    title: "Find services at runtime",
    description:
      "The client asks the registry for the current catalog and subscribes to its event stream, so a service that registers or shuts down shows up or disappears without a refresh. It calls the URL the registry returns, never a hard-coded address.",
  },
  analysis: {
    title: "Send one request to one service",
    description:
      "The client calls the selected service over HTTP/JSON. That service reads the shared historical dataset with its read-only database role; analysis services do not call each other.",
  },
  failover: {
    title: "Keep discovery available",
    description:
      "If the primary registry cannot answer, the client switches to the backup and subscribes to its events instead, then returns to the primary once it recovers. This control is a visual simulation only; it does not stop or change either live registry.",
  },
};

export function ArchitecturePage() {
  const { isLoading, error, totalCount, isBackup } = useCatalogController();
  const [activeStep, setActiveStep] = useState<DemoStep>("discovery");
  const [simulatePrimaryFailure, setSimulatePrimaryFailure] = useState(false);

  const liveRegistryLabel = isLoading
    ? "Checking registry"
    : error
      ? "Registry unavailable"
      : isBackup
        ? "Backup registry responding"
        : "Primary registry responding";
  const liveDotClassName = [
    styles.liveDot,
    isLoading ? styles.liveDotLoading : "",
    error ? styles.liveDotError : "",
    !isLoading && !error && isBackup ? styles.liveDotBackup : "",
  ].filter(Boolean).join(" ");
  const primaryRegistryClassName = [
    styles.node,
    styles.registryNode,
    simulatePrimaryFailure ? styles.primaryFailed : "",
    !simulatePrimaryFailure && !isLoading && !error && !isBackup ? styles.primaryActive : "",
  ].filter(Boolean).join(" ");
  const backupRegistryClassName = [
    styles.node,
    styles.registryNode,
    !simulatePrimaryFailure && !isLoading && !error && isBackup ? styles.backupActive : "",
    simulatePrimaryFailure ? styles.backupActive : "",
  ].filter(Boolean).join(" ");

  return (
    <main className={styles.page}>
      <header className={styles.topbar}>
        <Link className={styles.brand} to="/" aria-label="StockBridge architecture overview">
          <span className={styles.brandMark} aria-hidden="true">S</span>
          <span>StockBridge</span>
        </Link>
        <nav className={styles.navigation} aria-label="Main navigation">
          <Link className={styles.activeNav} to="/" aria-current="page">Architecture</Link>
          <Link to="/services">Service catalog</Link>
        </nav>
        <span className={styles.environment}>S3–S7 · IBM ROLLOUT PENDING</span>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>SOFTWARE ARCHITECTURE · LIVE SYSTEM MAP</p>
          <h1>StockBridge, from discovery to data.</h1>
          <p className={styles.intro}>
            An architecture-first tour of service discovery, registry resilience,
            independent analysis services, and a controlled stock-data pipeline.
          </p>
          <div className={styles.heroActions}>
            <Link className={styles.primaryAction} to="/services">Explore the services <span aria-hidden="true">→</span></Link>
            <a className={styles.secondaryAction} href="#architecture">View system map</a>
          </div>
        </div>
        <aside className={styles.livePanel} aria-live="polite">
          <div className={styles.livePanelHeading}>
            <span className={liveDotClassName} aria-hidden="true" />
            Live registry snapshot
          </div>
          <strong>{liveRegistryLabel}</strong>
          <p>{isLoading ? "Reading the service catalog…" : error ? error.message : `${totalCount} service${totalCount === 1 ? "" : "s"} currently discoverable`}</p>
          <span className={styles.liveDisclaimer}>Live status is separate from the simulation below.</span>
        </aside>
      </section>

      <section className={styles.content} id="architecture">
        <div className={styles.sectionIntro}>
          <div>
            <p className={styles.sectionEyebrow}>THE SYSTEM</p>
            <h2>One client. Independent services. Shared data.</h2>
          </div>
          <p>Components communicate through HTTP/JSON. Discovery and data access stay decoupled.</p>
        </div>

        <div className={styles.architectureCard}>
          <div className={styles.architectureLegend}>
            <span><i className={styles.legendRequest} /> Request / discovery path</span>
            <span><i className={styles.legendData} /> Data pipeline</span>
          </div>

          <div className={styles.topology} role="group" aria-label="StockBridge system architecture">
            <div className={`${styles.node} ${styles.clientNode}`}>
              <span className={styles.nodeTag}>CONSUMER</span>
              <strong>StockBridge client</strong>
              <span>React · service discovery</span>
            </div>

            <div className={`${styles.connector} ${styles.downConnector}`}>
              <span>Catalog query + event stream (pub/sub)</span><i />
            </div>

            <div className={styles.registryPair}>
              <div className={primaryRegistryClassName}>
                <span className={styles.nodeTag}>REGISTRY · PRIMARY</span>
                <strong>Primary registry</strong>
                <span>Answers the client · publishes catalog events</span>
              </div>
              <div className={styles.registryLink}><span>sync both ways</span><i /></div>
              <div className={backupRegistryClassName}>
                <span className={styles.nodeTag}>REGISTRY · BACKUP</span>
                <strong>Backup registry</strong>
                <span>Answers the client on failover · publishes events</span>
              </div>
            </div>

            <div className={`${styles.connector} ${styles.downConnector}`}>
              <span>Register + heartbeat to both · client calls the discovered URL</span><i />
            </div>

            <div className={styles.serviceNode}>
              <div className={styles.serviceNodeHeading}>
                <span className={styles.nodeTag}>ANALYSIS SERVICES</span>
                <span className={styles.deploymentTag}>S3–S7 IBM deployment pending</span>
              </div>
              <div className={styles.servicePills}>
                {["S1 · History", "S2 · ROI", "S3 · Compare", "S4 · Alerts", "S5 · Portfolio", "S6 · Movers", "S7 · Average"].map((item) => (
                  <span key={item}>{item}</span>
                ))}
              </div>
              <span>Independent services · no service-to-service calls</span>
            </div>

            <div className={styles.dataFlows}>
              <section className={styles.dataFlow} aria-label="Analysis service read path">
                <div className={styles.flowTitle}>
                  <span className={styles.nodeTag}>READ PATH</span>
                  <strong>Analysis services</strong>
                </div>
                <div className={styles.flowSequence}>
                  <span className={styles.flowNode}>S1–S7</span>
                  <span className={styles.flowArrow}>read-only →</span>
                  <span className={styles.flowNode}>PostgreSQL</span>
                </div>
                <span className={styles.flowCaption}>The analysis services can query the shared dataset but cannot write to it.</span>
              </section>
              <section className={`${styles.dataFlow} ${styles.pipelineFlow}`} aria-label="Stock data ingestion path">
                <div className={styles.flowTitle}>
                  <span className={styles.nodeTag}>INGESTION PATH</span>
                  <strong>One-shot data loader</strong>
                </div>
                <div className={styles.flowSequence}>
                  <span className={styles.flowNode}>Alpha Vantage</span>
                  <span className={styles.flowArrow}>daily prices →</span>
                  <span className={styles.flowNode}>Data loader</span>
                  <span className={styles.flowArrow}>validated writes →</span>
                  <span className={styles.flowNode}>PostgreSQL</span>
                </div>
                <span className={styles.flowCaption}>The CSV seed is an API-free alternative. Neither ingestion path runs during analysis requests.</span>
              </section>
            </div>
          </div>

          <div className={styles.architectureNote}>
            <strong>Data integrity boundary</strong>
            <p>Analysis services use a read-only database role. Only the loader has write access, so user analysis requests never trigger provider calls.</p>
          </div>
        </div>
      </section>

      <section className={styles.content}>
        <div className={styles.sectionIntro}>
          <div>
            <p className={styles.sectionEyebrow}>INTERACTIVE SYSTEM DEMO</p>
            <h2>Explore the behavior behind the architecture.</h2>
          </div>
          <p>Explore service discovery, analysis requests, and registry failover.</p>
        </div>
        <div className={styles.demoCard}>
          <div className={styles.stepList} role="group" aria-label="Architecture demo steps">
            {demoSteps.map((step) => (
              <button
                key={step.id}
                type="button"
                aria-pressed={activeStep === step.id}
                className={activeStep === step.id ? styles.activeStep : ""}
                onClick={() => setActiveStep(step.id)}
              >
                <span>{step.number}</span>{step.label}
              </button>
            ))}
          </div>
          <div className={styles.demoBody}>
            <div>
              <p className={styles.sectionEyebrow}>STEP {demoSteps.find((step) => step.id === activeStep)?.number}</p>
              <h3>{demoCopy[activeStep].title}</h3>
              <p>{demoCopy[activeStep].description}</p>
            </div>
            {activeStep === "failover" ? (
              <div className={styles.simulation}>
                <div className={styles.simulationLabel}>SIMULATION · LIVE REGISTRIES UNCHANGED</div>
                <p>{simulatePrimaryFailure
                  ? "Simulated: primary unavailable → client retries → backup answers."
                  : "Illustrate the fallback path without taking a service offline."}</p>
                <button
                  type="button"
                  className={simulatePrimaryFailure ? styles.resetButton : styles.simulateButton}
                  aria-pressed={simulatePrimaryFailure}
                  onClick={() => setSimulatePrimaryFailure((current) => !current)}
                >
                  {simulatePrimaryFailure ? "Reset simulation" : "Simulate primary failure"}
                </button>
              </div>
            ) : (
              <div className={styles.flowCallout}>
                <span>{activeStep === "discovery" ? "DISCOVERY" : "REQUEST / RESPONSE"}</span>
                <strong>{activeStep === "discovery" ? "Client → Registry" : "Client → Service → Database"}</strong>
                <Link to={activeStep === "discovery" ? "/services" : "/service/s1"}>
                  {activeStep === "discovery" ? "Open live service catalog →" : "Open historical lookup →"}
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className={`${styles.content} ${styles.detailsGrid}`}>
        <article className={styles.detailCard}>
          <p className={styles.sectionEyebrow}>DATASET</p>
          <h2>Shared historical market data</h2>
          <p>Analysis services read OHLCV price history and company metadata from PostgreSQL using a read-only database role.</p>
          <div className={styles.dataTags}>
            {["OHLCV", "Company & sector", "Returns", "Alerts", "Portfolio", "Moving averages"].map((tag) => <span key={tag}>{tag}</span>)}
          </div>
        </article>
        <article className={styles.detailCard}>
          <p className={styles.sectionEyebrow}>DATA INGESTION</p>
          <h2>Seed safely. Refresh deliberately.</h2>
          <p>The CSV seed is API-free. A live loader run calls Alpha Vantage within its configured request budget, validates rows, and records the run. Neither path is triggered by analysis requests.</p>
          <div className={styles.pipelineFacts}>
            <span><strong>1</strong> database writer</span>
            <span><strong>25/day</strong> default API request budget</span>
            <span><strong>15s</strong> default between provider calls</span>
          </div>
          <p className={styles.pendingNote}>Live loader actions require server-side operator authorization and an explicitly configured Code Engine job. No provider request runs automatically.</p>
        </article>
        <LoaderControls />
      </section>

      <footer className={styles.footer}>
        <span>StockBridge · Architecture demonstration</span>
        <Link to="/services">Browse all services <span aria-hidden="true">→</span></Link>
      </footer>
    </main>
  );
}
