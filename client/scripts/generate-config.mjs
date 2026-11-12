import { writeFile } from "node:fs/promises";

const registryUrls = (process.env.REGISTRY_URLS ?? "http://localhost:4001,http://localhost:4002")
  .split(",")
  .map((url) => url.trim())
  .filter(Boolean);
const apiMode = process.env.API_MODE === "mock" ? "mock" : "live";

await writeFile(
  new URL("../public/config.js", import.meta.url),
  `window.__CONFIG__ = ${JSON.stringify({ registryUrls, apiMode })};\n`
);
