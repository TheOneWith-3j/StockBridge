import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { searchServices } from "../../api/registryClient";
import type { Service } from "../../api/types";

export function useCatalogController() {
  const [query, setQuery] = useState("");

  // Efficient Service Discovery:
  // - Polls every 10s instead of 4s (cuts network calls by 60%)
  // - Stale time of 5s avoids redundant refetches when focusing/re-rendering
  const queryResult = useQuery({
    queryKey: ["services", "catalog"],
    queryFn: () => searchServices(""),
    staleTime: 5000,
    refetchInterval: 10000, // Balanced polling for live discovery without network flood
  });

  const isBackup = queryResult.data?.registryRole === "backup";
  const allServices = queryResult.data?.services ?? [];

  // Robust, instant client-side filtering with full edge-case protection
  const filteredServices = useMemo(() => {
    const rawSearch = query.trim().toLowerCase();
    
    // Sort all services alphabetically/numerically by serviceId (S1 before S2)
    const baseSorted = [...allServices].sort((a: Service, b: Service) => {
      return a.serviceId.localeCompare(b.serviceId, undefined, { numeric: true, sensitivity: 'base' });
    });

    if (!rawSearch) {
      return baseSorted;
    }

    // Split search terms to support multi-word queries (e.g. "historical lookup" or "s1 stock")
    const searchTerms = rawSearch.split(/\s+/).filter(Boolean);

    return baseSorted.filter((s: Service) => {
      const id = (s.serviceId || "").toLowerCase();
      const name = (s.name || "").toLowerCase();
      const desc = (s.description || "").toLowerCase();
      const tags = (s.tags || []).map((t) => (t || "").toLowerCase());
      
      const combinedText = `${id} ${name} ${desc} ${tags.join(" ")}`;

      // Every term in the search box must match at least one attribute of the service
      return searchTerms.every((term) => combinedText.includes(term));
    });
  }, [allServices, query]);

  return {
    query,
    setQuery,
    isLoading: queryResult.isLoading,
    error: queryResult.error,
    services: filteredServices,
    totalCount: allServices.length,
    filteredCount: filteredServices.length,
    isBackup,
  };
}
