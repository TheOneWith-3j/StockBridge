import { getConfig } from "./config";
import type { RegistryResponse, RegistryRole, Service } from "./types";

const REQUEST_TIMEOUT_MS = 2000;
const RETRIES_PER_REGISTRY = 1;
// While on a backup, check this often whether the primary is back.
const PRIMARY_PROBE_INTERVAL_MS = 15_000;

let preferredRegistryIndex = 0;
let lastPrimaryProbe = 0;

export class RegistryClientError extends Error {
  readonly hint?: string;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = "RegistryClientError";
    this.hint = hint;
  }
}

interface ServicesBody {
  services?: Service[];
  role?: string;
  error?: string | { message?: string; hint?: string };
}

async function requestServices(url: string, query: string): Promise<{ services: Service[]; role?: string }> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${url}/services?q=${encodeURIComponent(query)}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    const body = (await response.json()) as ServicesBody;
    if (!response.ok) {
      const error = typeof body.error === "string" ? { message: body.error } : body.error;
      throw new RegistryClientError(
        error?.message ?? "The registry could not complete the search.",
        error?.hint
      );
    }
    if (!Array.isArray(body.services)) {
      throw new RegistryClientError("The registry returned an invalid response.");
    }
    return { services: body.services, role: body.role };
  } finally {
    window.clearTimeout(timeout);
  }
}

function roleFor(index: number, reported?: string): RegistryRole {
  if (reported) return reported.toLowerCase() === "primary" ? "primary" : "backup";
  return index === 0 ? "primary" : "backup";
}

// Registries are tried in order of preference, starting with the last one that
// answered. While running on a backup, the primary is retried every
// PRIMARY_PROBE_INTERVAL_MS so the client fails back once it recovers.
function registryOrder(count: number): number[] {
  const order = Array.from({ length: count }, (_, offset) => (preferredRegistryIndex + offset) % count);
  const probePrimary = preferredRegistryIndex !== 0 && Date.now() - lastPrimaryProbe >= PRIMARY_PROBE_INTERVAL_MS;
  if (!probePrimary) return order;

  lastPrimaryProbe = Date.now();
  return [0, ...order.filter((index) => index !== 0)];
}

export async function searchServices(query: string): Promise<RegistryResponse> {
  const { registryUrls } = getConfig();
  const probingPrimary = preferredRegistryIndex !== 0;
  let lastError: unknown = new RegistryClientError("No registry is configured.");

  for (const index of registryOrder(registryUrls.length)) {
    // A failback probe gets one quick attempt so a dead primary costs little.
    const retries = probingPrimary && index === 0 ? 0 : RETRIES_PER_REGISTRY;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const { services, role } = await requestServices(registryUrls[index], query);
        if (index !== 0 && preferredRegistryIndex === 0) {
          // Just failed over: wait a full probe interval before trying the primary again.
          lastPrimaryProbe = Date.now();
        }
        preferredRegistryIndex = index;
        return {
          services,
          registryRole: roleFor(index, role),
          registryUrl: registryUrls[index]
        };
      } catch (error) {
        lastError = error;
        if (error instanceof RegistryClientError && error.hint) {
          throw error;
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new RegistryClientError("All configured registries are unreachable.");
}

export function resetRegistryPreference() {
  preferredRegistryIndex = 0;
  lastPrimaryProbe = 0;
}
