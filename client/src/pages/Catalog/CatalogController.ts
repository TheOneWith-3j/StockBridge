import { useState, useDeferredValue } from "react";
import { useQuery } from "@tanstack/react-query";
import { searchServices } from "../../api/registryClient";

export function useCatalogController() {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);

  const queryResult = useQuery({
    queryKey: ["services", deferredQuery],
    queryFn: () => searchServices(deferredQuery),
    refetchInterval: 4000, // Poll registry every 4 seconds for live discovery and failover
  });

  const isBackup = queryResult.data?.registryRole === "backup";

  return {
    query,
    setQuery,
    isLoading: queryResult.isLoading,
    error: queryResult.error,
    services: queryResult.data?.services ?? [],
    totalCount: queryResult.data?.services.length ?? 0,
    isBackup,
  };
}
