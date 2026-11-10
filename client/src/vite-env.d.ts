/// <reference types="vite/client" />

interface Window {
  __CONFIG__?: {
    registryUrls?: string[];
    apiMode?: "mock" | "live";
  };
}
