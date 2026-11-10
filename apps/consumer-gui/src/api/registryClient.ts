import { getConfig } from "./config";
import type { RegistryError, RegistryResponse, Service } from "./types";

const REQUEST_TIMEOUT_MS = 2000;
const RETRIES_PER_REGISTRY = 1;
let preferredRegistryIndex = 0;

export class RegistryClientError extends Error {
  readonly hint?: string;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = "RegistryClientError";
    this.hint = hint;
  }
}

async function requestServices(url: string, query: string): Promise<Service[]> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${url}/services?q=${encodeURIComponent(query)}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    const body = (await response.json()) as RegistryError | { services: Service[] };
    if (!response.ok) {
      const error = "error" in body ? body.error : undefined;
      throw new RegistryClientError(
        error?.message ?? "The registry could not complete the search.",
        error?.hint
      );
    }
    if (!("services" in body)) {
      throw new RegistryClientError("The registry returned an invalid response.");
    }
    return body.services;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function searchServices(query: string): Promise<RegistryResponse> {
  const { registryUrls } = getConfig();
  const orderedIndexes = registryUrls.map((_, offset) => (preferredRegistryIndex + offset) % registryUrls.length);
  let lastError: unknown = new RegistryClientError("No registry is configured.");

  for (const index of orderedIndexes) {
    for (let attempt = 0; attempt <= RETRIES_PER_REGISTRY; attempt += 1) {
      try {
        const services = await requestServices(registryUrls[index], query);
        preferredRegistryIndex = index;
        return {
          services,
          registryRole: index === 0 ? "primary" : "backup"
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
