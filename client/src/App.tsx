import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { searchServices } from "./api/registryClient";
import { ServiceCard } from "./components/ServiceCard";
import styles from "./App.module.css";

export function App() {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const result = useQuery({ queryKey: ["services", deferredQuery], queryFn: () => searchServices(deferredQuery) });

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>STOCK DATA PLATFORM</p>
        <h1>Find the right analysis service.</h1>
        <p className={styles.lede}>Discover independent stock tools through the StockBridge registry.</p>
        <label className={styles.searchLabel} htmlFor="service-search">Search services</label>
        <input id="service-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try “trend” or “portfolio”" />
      </header>
      <section className={styles.results} aria-live="polite">
        {result.isLoading && <p className={styles.message}>Loading available services…</p>}
        {result.error && <div className={`${styles.message} ${styles.error}`}><strong>We couldn’t reach the registry.</strong><span>{result.error.message}</span>{result.error instanceof Error && "hint" in result.error && <span>{String(result.error.hint)}</span>}</div>}
        {result.data && <><div className={styles.status}><span>{result.data.services.length} service{result.data.services.length === 1 ? "" : "s"} found</span><span className={styles.registry}>{result.data.registryRole} registry</span></div>{result.data.services.length === 0 ? <p className={styles.message}>No services match that search.</p> : <div className={styles.grid}>{result.data.services.map((service) => <ServiceCard key={service.serviceId} service={service} />)}</div>}</>}
      </section>
    </main>
  );
}
