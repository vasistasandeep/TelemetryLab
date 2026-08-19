"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function DiagnoseError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[DiagnoseError]", {
      route: typeof window !== "undefined" ? window.location.pathname : "unknown",
      timestamp: new Date().toISOString(),
      message: error.message,
      digest: error.digest,
    });
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 text-center shadow-lg">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10">
          <span className="text-2xl">🩺</span>
        </div>
        <h2 className="mb-2 text-lg font-semibold text-foreground">
          Diagnosis error
        </h2>
        <p className="mb-6 text-sm text-muted">
          An error occurred during the diagnosis flow. You can retry or start a
          new diagnosis.
        </p>
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <button
            onClick={reset}
            className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent/80"
          >
            Retry
          </button>
          <Link
            href="/diagnose"
            className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm font-medium text-muted transition-colors hover:bg-card hover:text-foreground"
          >
            Return to intake
          </Link>
        </div>
      </div>
    </div>
  );
}
