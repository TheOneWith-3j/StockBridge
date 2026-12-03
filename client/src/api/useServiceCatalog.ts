import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { getConfig } from "./config";
import { searchServices } from "./registryClient";
import type { RegistryEvent } from "./types";

// poll less often while the event stream is connected
const POLL_WITH_STREAM_MS = 15_000;
const POLL_WITHOUT_STREAM_MS = 4_000;
const RECONNECT_DELAY_MS = 3_000;

export const SERVICES_QUERY_KEY = ["services"] as const;

// Refetch the catalog on every registry event. When the stream drops we
// refetch right away (that is what triggers failover) and reconnect later.
export function useRegistryEvents(registryUrl: string | undefined) {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<RegistryEvent | null>(null);
  const [reconnects, setReconnects] = useState(0);

  useEffect(() => {
    if (!registryUrl || typeof EventSource === "undefined" || getConfig().apiMode === "mock") {
      return undefined;
    }

    const source = new EventSource(`${registryUrl}/events`);
    let retryTimer: number | undefined;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: SERVICES_QUERY_KEY });

    source.onopen = () => setConnected(true);
    source.addEventListener("snapshot", refresh);
    source.onmessage = (message) => {
      try {
        setLastEvent(JSON.parse(message.data) as RegistryEvent);
      } catch {
        // bad payload, still refresh
      }
      refresh();
    };
    source.onerror = () => {
      source.close();
      setConnected(false);
      refresh();
      retryTimer = window.setTimeout(() => setReconnects((n) => n + 1), RECONNECT_DELAY_MS);
    };

    return () => {
      window.clearTimeout(retryTimer);
      source.close();
      setConnected(false);
    };
  }, [registryUrl, reconnects, queryClient]);

  return { connected, lastEvent };
}

export function useServiceCatalog(search = "") {
  const term = search.trim();
  const [streamUp, setStreamUp] = useState(false);
  const refetchInterval = streamUp ? POLL_WITH_STREAM_MS : POLL_WITHOUT_STREAM_MS;

  const all = useQuery({
    queryKey: [...SERVICES_QUERY_KEY, ""],
    queryFn: () => searchServices(""),
    refetchInterval,
  });

  // search itself is done by the registry
  const matches = useQuery({
    queryKey: [...SERVICES_QUERY_KEY, term],
    queryFn: () => searchServices(term),
    enabled: term.length > 0,
    placeholderData: keepPreviousData,
    refetchInterval,
  });

  const events = useRegistryEvents(all.data?.registryUrl);
  useEffect(() => setStreamUp(events.connected), [events.connected]);

  const source = term ? matches : all;
  const services = [...(source.data?.services ?? [])].sort((a, b) =>
    a.serviceId.localeCompare(b.serviceId, undefined, { numeric: true, sensitivity: "base" })
  );

  return {
    services,
    allServices: all.data?.services ?? [],
    totalCount: all.data?.services.length ?? 0,
    isLoading: all.isLoading,
    isSearching: Boolean(term) && matches.isFetching,
    error: all.error ?? (term ? matches.error : null),
    registryRole: all.data?.registryRole,
    isBackup: all.data?.registryRole === "backup",
    liveUpdates: events.connected,
    lastEvent: events.lastEvent,
  };
}
