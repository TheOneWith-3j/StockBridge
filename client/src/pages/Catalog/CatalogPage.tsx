import { useCatalogController } from "./CatalogController";
import { ServiceCard } from "../../components/ServiceCard";
import styles from "../../styles/Catalog.module.css";

export function CatalogPage() {
  const {
    query,
    setQuery,
    isLoading,
    error,
    services,
    totalCount,
    isBackup,
  } = useCatalogController();

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>STOCK DATA PLATFORM</p>
        <h1>Find the right analysis service.</h1>
        <p className={styles.lede}>Discover independent stock tools dynamically provisioned through the StockBridge registry.</p>
        <label className={styles.searchLabel} htmlFor="service-search">Search services</label>
        <input 
          id="service-search" 
          value={query} 
          onChange={(event) => setQuery(event.target.value)} 
          placeholder="Try “historical”, “roi”, or “trend”" 
        />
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
              <span>{totalCount} active service{totalCount === 1 ? "" : "s"} provisioned</span>
              <span className={`${styles.registryBadge} ${isBackup ? styles.registryBackup : styles.registryPrimary}`}>
                <span className={`${styles.dot} ${isBackup ? styles.dotBackup : styles.dotPrimary}`} />
                {isBackup ? "Failover: Backup Registry" : "Primary Registry"}
              </span>
            </div>

            {services.length === 0 ? (
              <p className={styles.message}>No services match that search.</p>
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
