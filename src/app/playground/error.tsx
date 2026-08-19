"use client";

import { useEffect } from "react";

export default function PlaygroundError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[PlaygroundError]", {
      route: typeof window !== "undefined" ? window.location.pathname : "unknown",
      timestamp: new Date().toISOString(),
      message: error.message,
      digest: error.digest,
    });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 text-center shadow-lg">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10">
          <span className="text-2xl">🔧</span>
        </div>
        <h2 className="mb-2 text-lg font-semibold text-foreground">
          Playground error
        </h2>
        <p className="mb-6 text-sm text-muted">
          The playground encountered an error. Reset the state to continue
          experimenting.
        </p>
        <button
          onClick={reset}
          className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent/80"
        >
          Reset state
        </button>
      </div>
    </div>
  );
}
