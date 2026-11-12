import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { searchServices } from "./api/registryClient";
import { ServiceCard } from "./components/ServiceCard";
import styles from "./App.module.css";

export function App() {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const result = useQuery({ 
    queryKey: ["services", deferredQuery], 
    queryFn: () => searchServices(deferredQuery),
    refetchInterval: 4000 // Poll registry every 4 seconds to reflect live dynamic provisioning
  });

  const isBackup = result.data?.registryRole === "backup";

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
        {result.isLoading && <p className={styles.message}>Loading available services…</p>}
        {result.error && (
          <div className={`${styles.message} ${styles.error}`}>
            <strong>We couldn't reach any service registry.</strong>
            <span>{result.error.message}</span>
            {result.error instanceof Error && "hint" in result.error && <span>{String(result.error.hint)}</span>}
          </div>
        )}

        {result.data && (
          <>
            <div className={styles.status}>
              <span>{result.data.services.length} active service{result.data.services.length === 1 ? "" : "s"} provisioned</span>
              <span className={`${styles.registryBadge} ${isBackup ? styles.registryBackup : styles.registryPrimary}`}>
                <span className={`${styles.dot} ${isBackup ? styles.dotBackup : styles.dotPrimary}`} />
                {isBackup ? "Failover: Backup Registry" : "Primary Registry"}
              </span>
            </div>

            {result.data.services.length === 0 ? (
              <p className={styles.message}>No services match that search.</p>
            ) : (
              <div className={styles.grid}>
                {result.data.services.map((service) => (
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
