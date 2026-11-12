import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./App";
import "./styles.css";
import { getConfig } from "./api/config";
import { ErrorBoundary } from "./components/ErrorBoundary";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

async function start() {
  if (getConfig().apiMode === "mock") {
    const { worker } = await import("./mocks/browser");
    await worker.start({ onUnhandledRequest: "bypass" });
  }
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

void start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "The application failed to start.";
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <ErrorBoundary>
      <main role="alert">
        <h1>StockBridge could not start.</h1>
        <p>{message}</p>
        <button type="button" onClick={() => window.location.reload()}>Reload application</button>
      </main>
    </ErrorBoundary>
  );
});
