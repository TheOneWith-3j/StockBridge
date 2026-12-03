import { useState, useEffect, type ReactNode } from "react";
import styles from "../styles/ErrorBoundary.module.css";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: (error: Error, reset: () => void) => ReactNode;
}

export function ErrorBoundary({ children, fallback }: ErrorBoundaryProps) {
  const [errorState, setErrorState] = useState<Error | null>(null);

  useEffect(() => {
    function handleWindowError(event: ErrorEvent) {
      console.error("ErrorBoundary caught window error:", event.error);
      setErrorState(event.error instanceof Error ? event.error : new Error(event.message));
    }

    function handleRejection(event: PromiseRejectionEvent) {
      console.error("ErrorBoundary caught unhandled rejection:", event.reason);
      const err = event.reason instanceof Error 
        ? event.reason 
        : new Error(String(event.reason || "Unhandled asynchronous error"));
      setErrorState(err);
    }

    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleRejection);

    return () => {
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  function handleReset() {
    setErrorState(null);
    window.location.reload();
  }

  if (errorState) {
    if (fallback) {
      return <>{fallback(errorState, handleReset)}</>;
    }

    return (
      <main className={styles.boundary} role="alert">
        <div className={styles.card}>
          <p className={styles.eyebrow}>CRITICAL APPLICATION ERROR</p>
          <h1>Something unexpected happened.</h1>
          <p className={styles.message}>
            {errorState.message || "An unexpected application error occurred."}
          </p>
          <button
            type="button"
            className={styles.reload}
            onClick={handleReset}
          >
            Reload application
          </button>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
