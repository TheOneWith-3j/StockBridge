const fallbackUrls = ["http://localhost:4000", "http://localhost:4001"];

export function getConfig() {
  const config = window.__CONFIG__;
  return {
    apiMode: config?.apiMode ?? "mock",
    registryUrls: config?.registryUrls?.length ? config.registryUrls : fallbackUrls
  };
}
