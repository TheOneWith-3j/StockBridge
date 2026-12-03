import { useEffect, useState } from "react";
import { useServiceCatalog } from "../../api/useServiceCatalog";

const SEARCH_DEBOUNCE_MS = 250;

export function useCatalogController() {
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");

  // Send the search to the registry once the user pauses typing.
  useEffect(() => {
    const timer = window.setTimeout(() => setSubmittedQuery(query), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  const catalog = useServiceCatalog(submittedQuery);

  return {
    query,
    setQuery,
    isLoading: catalog.isLoading,
    error: catalog.error,
    services: catalog.services,
    totalCount: catalog.totalCount,
    filteredCount: catalog.services.length,
    isBackup: catalog.isBackup,
    liveUpdates: catalog.liveUpdates,
    lastEvent: catalog.lastEvent,
  };
}
