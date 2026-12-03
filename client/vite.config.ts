import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  return {
    plugins: [react()],
    server: {
      proxy: {
        "/api/loader": {
          target: env.LOADER_CONTROL_URL ?? "http://127.0.0.1:5008",
          changeOrigin: false,
        },
      },
    },
    test: { environment: "jsdom", setupFiles: "./src/test/setup.ts" },
  };
});
