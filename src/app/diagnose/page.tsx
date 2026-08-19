"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Editor, { loader } from "@monaco-editor/react";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/supabase/types";
import { HistorySidebar } from "@/components/triage/HistorySidebar";
import { ScanningIndicator, Skeleton } from "@/components/ui";
import { toast } from "sonner";

type DiagnosisCategory =
  | "otel_pipeline"
  | "cost_cardinality"
  | "latency_trace"
  | "slo_burn";

interface CategoryOption {
  value: DiagnosisCategory;
  label: string;
}

const MAX_PAYLOAD_LENGTH = 10_000;

const CATEGORIES: CategoryOption[] = [
  { value: "otel_pipeline", label: "OTel Pipeline Crash / Dropped Spans" },
  { value: "cost_cardinality", label: "Cloud Telemetry Bill Spike" },
  { value: "latency_trace", label: "High p99 Latency / Bottleneck" },
  { value: "slo_burn", label: "SLO Alert Noise" },
];

const SAMPLE_PAYLOADS: Record<DiagnosisCategory, { content: string; language: string }> = {
  otel_pipeline: {
    language: "yaml",
    content: `receivers:
  otlp:
    protocols:
      grpc:
        endpoint: "0.0.0.0:4317"
      http:
        endpoint: "0.0.0.0:4318"

processors:
  batch:
    timeout: 5s
    send_batch_size: 512

exporters:
  otlp:
    endpoint: "tempo.monitoring.svc:4317"
    tls:
      insecure: true

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: []
      exporters: [otlp]

# Issue: Collector restarting every ~10 minutes under load.
# Logs show: "sending queue is full" and "dropping spans"
# Memory usage spikes to 2GB before OOM kill.
# No memory_limiter processor configured.
`,
  },
  cost_cardinality: {
    language: "promql",
    content: `# Prometheus metrics showing cardinality explosion
# Current active series count: 4.2M (was 200K last month)

# High-cardinality metric identified:
http_requests_total{
  method="GET",
  path="/api/v1/users/{user_id}",
  status="200",
  instance="pod-xyz-abc123",
  user_id="*",
  request_id="*",
  trace_id="*"
}

# Vendor bill jumped from $800/mo to $14,200/mo
# Labels user_id, request_id, trace_id have unbounded cardinality
# 48 microservices, each emitting ~87K unique series

# Current relabeling rules:
metric_relabel_configs:
  - source_labels: [__name__]
    regex: "go_.*"
    action: drop
`,
  },
  latency_trace: {
    language: "plaintext",
    content: `Trace ID: 7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d
Duration: 12,847ms (p99 target: 500ms)

Span Timeline:
├─ [API Gateway] POST /checkout  ............ 12,847ms
│  ├─ [Auth Service] ValidateToken  ......... 45ms
│  ├─ [Inventory Service] CheckStock  ....... 230ms
│  ├─ [Payment Service] ProcessPayment  ..... 11,890ms ⚠️ BOTTLENECK
│  │  ├─ [Stripe API] CreateCharge  ......... 890ms
│  │  ├─ [Payment DB] INSERT transaction  ... 10,200ms ⚠️ CRITICAL
│  │  │  └─ Status: Lock wait timeout exceeded
│  │  └─ [Payment Service] Retry #1  ........ 780ms
│  └─ [Notification Service] SendEmail  ..... 120ms

Error Events:
- Payment DB: "Lock wait timeout exceeded; try restarting transaction"
- Connection pool exhausted: 50/50 connections in use
- 3 retry attempts before success

Environment: production-us-east-1
Database: PostgreSQL 14.2, RDS db.r5.xlarge
Connection pool: PgBouncer, max_connections=50
`,
  },
  slo_burn: {
    language: "yaml",
    content: `# SLO Alert Configuration
# Problem: Firing 47 alerts/week, team experiencing alert fatigue

groups:
  - name: slo-burn-rate
    rules:
      - alert: HighBurnRate_5xx
        expr: |
          (
            sum(rate(http_requests_total{status=~"5.."}[5m]))
            /
            sum(rate(http_requests_total[5m]))
          ) > 0.001
        for: 1m
        labels:
          severity: critical
        annotations:
          summary: "Error rate exceeding SLO burn rate"

# Current SLO: 99.9% availability (43.2 min/month budget)
# Window: 30-day rolling
# Issue: Single-window alert with 5m range and 1m 'for' duration
# Result: Fires on transient blips that self-heal in <2 minutes
# Missing: Multi-window burn rate (14.4x short / 2x long)
# Missing: Ticket-level vs page-level severity separation
`,
  },
};

function getEditorLanguage(category: DiagnosisCategory | ""): string {
  if (!category) return "yaml";
  return SAMPLE_PAYLOADS[category as DiagnosisCategory]?.language ?? "yaml";
}

export default function DiagnosePage() {
  const router = useRouter();
  const [category, setCategory] = useState<DiagnosisCategory | "">("");
  const [editorContent, setEditorContent] = useState<string>("");

  // Auth & profile state
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  // Modal state
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showCreditsExhausted, setShowCreditsExhausted] = useState(false);

  // Validation state
  const [payloadError, setPayloadError] = useState<string>("");
  const [categoryError, setCategoryError] = useState<string>("");
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);

  // Monaco editor load state
  const [editorLoadFailed, setEditorLoadFailed] = useState(false);
  const editorMountedRef = useRef(false);

  // Detect Monaco editor load failures
  useEffect(() => {
    // Give Monaco 10 seconds to load; if it hasn't mounted by then, fall back
    const timeout = setTimeout(() => {
      if (!editorMountedRef.current) {
        setEditorLoadFailed(true);
      }
    }, 10_000);

    // Also attempt to pre-init Monaco and catch CDN failures
    loader.init().catch(() => {
      setEditorLoadFailed(true);
    });

    return () => clearTimeout(timeout);
  }, []);

  // Network/submission state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [networkError, setNetworkError] = useState<string>("");

  // Track whether max chars toast has been shown (prevent spam)
  const hasShownMaxCharsToast = useRef(false);

  // Check auth and fetch profile on mount
  useEffect(() => {
    const supabase = createClient();

    async function checkAuthAndProfile() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        setIsAuthenticated(false);
        setProfile(null);
        return;
      }

      setIsAuthenticated(true);

      const { data: profileData } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .single();

      if (profileData) {
        setProfile(profileData as Profile);
      }
    }

    checkAuthAndProfile();

    // Listen for auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setIsAuthenticated(false);
        setProfile(null);
      } else {
        setIsAuthenticated(true);
        // Re-fetch profile on auth change
        supabase
          .from("profiles")
          .select("*")
          .eq("id", session.user.id)
          .single()
          .then(({ data }) => {
            if (data) setProfile(data as Profile);
          });
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Validate payload on content change
  const handleEditorChange = useCallback(
    (value: string | undefined) => {
      const content = value ?? "";
      setEditorContent(content);

      // Clear payload error when user starts typing (if they previously submitted)
      if (hasAttemptedSubmit && content.trim().length > 0) {
        setPayloadError("");
      }

      // Show toast when exceeding max length (once per overflow session)
      if (content.length > MAX_PAYLOAD_LENGTH && !hasShownMaxCharsToast.current) {
        toast.error("Payload exceeds maximum length (10,000 characters)");
        hasShownMaxCharsToast.current = true;
      }

      // Reset toast flag when back under limit
      if (content.length <= MAX_PAYLOAD_LENGTH) {
        hasShownMaxCharsToast.current = false;
      }
    },
    [hasAttemptedSubmit]
  );

  // Derived validation states
  const isPayloadOverLimit = editorContent.length > MAX_PAYLOAD_LENGTH;
  const isPayloadEmpty = editorContent.trim().length === 0;
  const isCategoryEmpty = category === "";
  const isFormInvalid = isPayloadOverLimit || isPayloadEmpty || isCategoryEmpty;

  function handleQuickLoad(cat: DiagnosisCategory) {
    setCategory(cat);
    setEditorContent(SAMPLE_PAYLOADS[cat].content);
    setCategoryError("");
    setPayloadError("");
    hasShownMaxCharsToast.current = false;
    toast.success(`Sample '${CATEGORIES.find((c) => c.value === cat)?.label}' loaded`);
  }

  const handleRunDiagnosis = useCallback(async () => {
    setHasAttemptedSubmit(true);
    setNetworkError("");

    // Client-side validation
    let hasValidationError = false;

    if (isCategoryEmpty) {
      setCategoryError("Please select a diagnosis category");
      hasValidationError = true;
    } else {
      setCategoryError("");
    }

    if (isPayloadEmpty) {
      setPayloadError("Please provide a configuration or payload to analyze");
      hasValidationError = true;
    } else if (isPayloadOverLimit) {
      setPayloadError(`Payload exceeds maximum length (${MAX_PAYLOAD_LENGTH.toLocaleString()} characters)`);
      hasValidationError = true;
    } else {
      setPayloadError("");
    }

    if (hasValidationError) {
      return;
    }

    // Guard: unauthenticated user
    if (!isAuthenticated) {
      setShowAuthModal(true);
      return;
    }

    // Guard: credits exhausted for non-Pro users
    if (profile && !profile.is_pro && profile.credits_remaining <= 0) {
      setShowCreditsExhausted(true);
      return;
    }

    // Submit diagnosis
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/diagnose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, payload: editorContent }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errorMessage = errorData.message || "Diagnosis failed — please try again";

        if (response.status === 403 && errorData.error === "credits_exhausted") {
          setShowCreditsExhausted(true);
        } else {
          toast.error(errorMessage);
        }
        return;
      }

      const data = await response.json();
      toast.success("Diagnosis complete");
      router.push(`/diagnose/${data.id}`);
    } catch (error) {
      // Network or unexpected error
      setNetworkError("Network error — please check your connection and try again");
      toast.error("Network error — please try again");
    } finally {
      setIsSubmitting(false);
    }
  }, [isAuthenticated, profile, category, editorContent, isCategoryEmpty, isPayloadEmpty, isPayloadOverLimit, router]);

  // Determine editor border class based on validation state
  const editorBorderClass = (() => {
    if (hasAttemptedSubmit && isPayloadEmpty) return "border-red-500";
    if (isPayloadOverLimit) return "border-red-500";
    return "border-border";
  })();

  return (
    <div className="flex-1 flex min-h-0">
      {/* History Sidebar */}
      <HistorySidebar />

      {/* Main Intake Form */}
      <main className="flex-1 flex flex-col overflow-y-auto">
        <div className="max-w-4xl w-full mx-auto p-6 md:p-10 space-y-6">
          {/* Page Header */}
          <div>
            <h1 className="text-2xl font-bold text-foreground">AI Triage Engine</h1>
            <p className="text-sm text-muted mt-1">
              Submit your observability issue for AI-powered diagnostics and remediation.
            </p>
          </div>

          {/* Category Selector */}
          <div className="space-y-2">
            <label
              htmlFor="category-select"
              className="block text-sm font-medium text-foreground"
            >
              Diagnosis Category
            </label>
            <select
              id="category-select"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as DiagnosisCategory | "");
                if (e.target.value) setCategoryError("");
              }}
              className={`w-full rounded-lg border ${
                categoryError ? "border-red-500" : "border-border"
              } bg-card px-4 py-2.5 text-sm text-foreground appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent transition-colors`}
              aria-invalid={!!categoryError}
              aria-describedby={categoryError ? "category-error" : undefined}
            >
              <option value="">Select a category...</option>
              {CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
            {categoryError && (
              <p id="category-error" className="text-xs text-red-500" role="alert">
                {categoryError}
              </p>
            )}
          </div>

          {/* Quick Load Sample Buttons */}
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Quick Load Sample</p>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.value}
                  onClick={() => handleQuickLoad(cat.value)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-border bg-card text-muted hover:text-foreground hover:border-accent/40 hover:bg-card/80 transition-colors"
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Monaco Editor (with fallback) */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-foreground">
              Configuration / Payload
            </label>

            {editorLoadFailed ? (
              /* Fallback: plain textarea when Monaco fails to load */
              <div className="space-y-2">
                <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2">
                  <p className="text-xs text-amber-400 flex items-center gap-1.5">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-3.5 w-3.5 flex-shrink-0"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                    >
                      <path
                        fillRule="evenodd"
                        d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                        clipRule="evenodd"
                      />
                    </svg>
                    Code editor failed to load. Using plain text editor instead.
                  </p>
                </div>
                <textarea
                  value={editorContent}
                  onChange={(e) => handleEditorChange(e.target.value)}
                  className={`w-full h-[400px] rounded-lg border ${editorBorderClass} bg-neutral-900 px-4 py-3 text-sm text-foreground font-mono resize-none focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent transition-colors`}
                  placeholder="Paste your configuration, logs, or query here..."
                  aria-invalid={!!payloadError}
                  aria-describedby={payloadError ? "payload-error" : undefined}
                />
              </div>
            ) : (
              /* Primary: Monaco Editor */
              <div className={`rounded-lg border ${editorBorderClass} overflow-hidden transition-colors`}>
                <Editor
                  height="400px"
                  language={getEditorLanguage(category)}
                  value={editorContent}
                  onChange={handleEditorChange}
                  theme="vs-dark"
                  loading={
                    <div className="flex items-center justify-center h-[400px] bg-neutral-900">
                      <p className="text-xs text-muted animate-pulse">Loading editor...</p>
                    </div>
                  }
                  onMount={() => {
                    // Editor mounted successfully
                    editorMountedRef.current = true;
                  }}
                  onValidate={() => {
                    // Monaco validation callback — used to confirm editor is functional
                  }}
                  options={{
                    minimap: { enabled: false },
                    fontSize: 13,
                    lineNumbers: "on",
                    scrollBeyondLastLine: false,
                    wordWrap: "on",
                    padding: { top: 12, bottom: 12 },
                    renderLineHighlight: "gutter",
                    overviewRulerLanes: 0,
                    hideCursorInOverviewRuler: true,
                    scrollbar: {
                      verticalScrollbarSize: 8,
                      horizontalScrollbarSize: 8,
                    },
                  }}
                />
              </div>
            )}

            {/* Character count */}
            <div className="flex items-center justify-between">
              <div>
                {payloadError && (
                  <p id="payload-error" className="text-xs text-red-500" role="alert">
                    {payloadError}
                  </p>
                )}
              </div>
              <p
                className={`text-xs ${
                  isPayloadOverLimit ? "text-red-500 font-semibold" : "text-muted"
                }`}
              >
                {editorContent.length.toLocaleString()} / {MAX_PAYLOAD_LENGTH.toLocaleString()} characters
              </p>
            </div>
          </div>

          {/* Network Error with Retry */}
          {networkError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3">
              <p className="text-sm text-red-400">{networkError}</p>
              <button
                onClick={handleRunDiagnosis}
                disabled={isSubmitting}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-red-500/40 text-red-400 hover:bg-red-500/20 transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Retry
              </button>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="button"
            onClick={handleRunDiagnosis}
            disabled={isPayloadOverLimit || isSubmitting}
            className="w-full rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-accent/90 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? "Running Diagnosis..." : "Run Diagnosis"}
          </button>

          {/* Loading State: Skeleton loaders + Scanning Indicator */}
          {isSubmitting && (
            <div className="space-y-6 rounded-xl border border-border bg-card p-6">
              <ScanningIndicator label="Scanning telemetry…" className="py-4" />
              <div className="space-y-3">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-20 w-full rounded-lg" />
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Authentication Required Modal */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <div className="relative w-full max-w-md mx-4 rounded-xl border border-border bg-card p-6 shadow-2xl">
            {/* Close button */}
            <button
              onClick={() => setShowAuthModal(false)}
              className="absolute top-3 right-3 text-muted hover:text-foreground transition-colors"
              aria-label="Close modal"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                  clipRule="evenodd"
                />
              </svg>
            </button>

            {/* Icon */}
            <div className="flex justify-center mb-4">
              <div className="rounded-full bg-accent/10 p-3">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-8 w-8 text-accent"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                  />
                </svg>
              </div>
            </div>

            <h2
              id="auth-modal-title"
              className="text-lg font-semibold text-foreground text-center"
            >
              Sign in required
            </h2>
            <p className="mt-2 text-sm text-muted text-center">
              You need to sign in before running a diagnosis. Your results will be saved to your account.
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                onClick={() => router.push("/auth")}
                className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent/90"
              >
                Sign in
              </button>
              <button
                onClick={() => setShowAuthModal(false)}
                className="w-full rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-muted hover:text-foreground transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Credits Exhausted Modal */}
      {showCreditsExhausted && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="credits-modal-title"
        >
          <div className="relative w-full max-w-md mx-4 rounded-xl border border-border bg-card p-6 shadow-2xl">
            {/* Close button */}
            <button
              onClick={() => setShowCreditsExhausted(false)}
              className="absolute top-3 right-3 text-muted hover:text-foreground transition-colors"
              aria-label="Close modal"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                  clipRule="evenodd"
                />
              </svg>
            </button>

            {/* Icon */}
            <div className="flex justify-center mb-4">
              <div className="rounded-full bg-amber-500/10 p-3">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-8 w-8 text-amber-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
                  />
                </svg>
              </div>
            </div>

            <h2
              id="credits-modal-title"
              className="text-lg font-semibold text-foreground text-center"
            >
              Credits exhausted
            </h2>
            <p className="mt-2 text-sm text-muted text-center">
              You&apos;ve used all your free diagnosis credits. Upgrade to Pro for unlimited AI-powered diagnostics and full remediation runbooks.
            </p>

            <div className="mt-6 flex flex-col gap-3">
              <button
                onClick={() => router.push("/pricing")}
                className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent/90"
              >
                Upgrade to Pro
              </button>
              <button
                onClick={() => setShowCreditsExhausted(false)}
                className="w-full rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-muted hover:text-foreground transition-colors"
              >
                Maybe later
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
