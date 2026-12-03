import { useCatalogController } from "./CatalogController";
import { ServiceCard } from "../../components/ServiceCard";
import styles from "../../styles/Catalog.module.css";
import { Link } from "react-router-dom";
import type { RegistryEvent } from "../../api/types";

const EVENT_LABELS: Record<RegistryEvent["type"], string> = {
  "service.registered": "registered",
  "service.deregistered": "deregistered",
  "service.unhealthy": "stopped sending heartbeats",
  "service.healthy": "is healthy again",
  "service.evicted": "was removed after missing heartbeats",
};

function describeEvent(event: RegistryEvent) {
  const time = new Date(event.at).toLocaleTimeString();
  return `${time}: ${event.serviceId} ${EVENT_LABELS[event.type] ?? event.type}`;
}

export function CatalogPage() {
  const {
    query,
    setQuery,
    isLoading,
    error,
    services,
    totalCount,
    filteredCount,
    isBackup,
    liveUpdates,
    lastEvent,
  } = useCatalogController();

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <Link className={styles.overviewLink} to="/" aria-label="Back to architecture overview">← Architecture overview</Link>
        <p className={styles.eyebrow}>STOCK DATA PLATFORM</p>
        <h1>Find the right analysis service.</h1>
        <p className={styles.lede}>Discover independent stock tools dynamically provisioned through the StockBridge registry.</p>
        <label className={styles.searchLabel} htmlFor="service-search">Search services</label>
        <div className={styles.searchWrapper}>
          <input 
            id="service-search" 
            className={styles.searchInput}
            value={query} 
            onChange={(event) => setQuery(event.target.value)} 
            placeholder="Try “historical”, “roi”, or “trend”" 
            autoComplete="off"
            spellCheck="false"
          />
          {query.trim().length > 0 && (
            <button
              type="button"
              className={styles.clearButton}
              onClick={() => setQuery("")}
              aria-label="Clear search"
              title="Clear search"
            >
              ✕
            </button>
          )}
        </div>
      </header>

      <section className={styles.results} aria-live="polite">
        {isLoading && <p className={styles.message}>Loading available services…</p>}
        {error && (
          <div className={`${styles.message} ${styles.error}`}>
            <strong>We couldn't reach any service registry.</strong>
            <span>{error.message}</span>
            {error instanceof Error && "hint" in error && <span>{String(error.hint)}</span>}
          </div>
        )}

        {!isLoading && !error && (
          <>
            <div className={styles.status}>
              <span>
                {query.trim() 
                  ? `Showing ${filteredCount} of ${totalCount} active service${totalCount === 1 ? "" : "s"}` 
                  : `${totalCount} active service${totalCount === 1 ? "" : "s"} provisioned`}
              </span>
              <span className={styles.badges}>
                <span
                  className={`${styles.registryBadge} ${liveUpdates ? styles.liveOn : styles.liveOff}`}
                  title={liveUpdates ? "Subscribed to registry events" : "Event stream unavailable, polling the registry"}
                >
                  <span className={`${styles.dot} ${liveUpdates ? styles.dotLive : styles.dotOff}`} />
                  {liveUpdates ? "Live updates" : "Polling"}
                </span>
                <span className={`${styles.registryBadge} ${isBackup ? styles.registryBackup : styles.registryPrimary}`}>
                  <span className={`${styles.dot} ${isBackup ? styles.dotBackup : styles.dotPrimary}`} />
                  {isBackup ? "Failover: Backup Registry" : "Primary Registry"}
                </span>
              </span>
            </div>

            {lastEvent && <p className={styles.lastEvent}>Last registry event, {describeEvent(lastEvent)}</p>}

            {services.length === 0 ? (
              <div className={styles.message}>
                {query.trim() ? (
                  <>
                    <p><strong>No services match “{query}”.</strong></p>
                    <p style={{ fontSize: "0.9rem", color: "#64748b" }}>
                      Try searching by capability, name, or service id (e.g. "s1", "roi", "lookup", "prices").
                    </p>
                  </>
                ) : (
                  <p><strong>No services are registered right now.</strong></p>
                )}
              </div>
            ) : (
              <div className={styles.grid}>
                {services.map((service) => (
                  <ServiceCard key={service.serviceId} service={service} />
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
