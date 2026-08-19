"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

const ERROR_DETAILS: Record<
  string,
  { title: string; description: string }
> = {
  service_unavailable: {
    title: "Authentication Unavailable",
    description:
      "The authentication service is temporarily unavailable. This is usually resolved within a few moments.",
  },
};

const DEFAULT_ERROR = {
  title: "Authentication Error",
  description: "An unexpected error occurred. Please try again.",
};

function AuthErrorContent() {
  const searchParams = useSearchParams();
  const errorCode = searchParams.get("error") ?? "";
  const redirectPath = searchParams.get("redirect") ?? "/";

  const { title, description } =
    ERROR_DETAILS[errorCode] ?? DEFAULT_ERROR;

  function handleRetry() {
    // Navigate to the originally intended destination — the proxy will
    // re-check auth and either let the user through or redirect to /auth
    window.location.href = redirectPath;
  }

  function handleGoToLogin() {
    const loginUrl = new URL("/auth", window.location.origin);
    loginUrl.searchParams.set("redirect", encodeURIComponent(redirectPath));
    window.location.href = loginUrl.toString();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md text-center space-y-6">
        {/* Error Icon */}
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-status-critical/10 border border-status-critical/30">
          <svg
            className="h-8 w-8 text-status-critical"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
            />
          </svg>
        </div>

        {/* Title and Description */}
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="text-sm text-muted">{description}</p>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={handleRetry}
            className="rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={handleGoToLogin}
            className="rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium text-card-foreground transition-colors hover:bg-neutral-800"
          >
            Go to Sign In
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AuthErrorPage() {
  return (
    <Suspense>
      <AuthErrorContent />
    </Suspense>
  );
}
