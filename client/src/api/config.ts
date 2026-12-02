const fallbackUrls = ["http://localhost:4001", "http://localhost:4002"];

export function getConfig() {
  const config = window.__CONFIG__;
  return {
    apiMode: config?.apiMode ?? "live",
    registryUrls: config?.registryUrls?.length ? config.registryUrls : fallbackUrls,
  };
}
