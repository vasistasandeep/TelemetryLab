"use client";

import { useMemo, useState } from "react";

// --- Types ---
interface TraceSpan {
  id: string;
  service: string;
  operation: string;
  startMs: number;
  durationMs: number;
  parentId: string | null;
  statusCode: number;
}

interface SpanMetadata {
  httpHeaders: Record<string, string>;
  attributes: Record<string, string | number | boolean>;
  errorEvents?: Array<{ name: string; message: string; timestamp: string }>;
}

// --- Service color map ---
const SERVICE_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  "API Gateway": { bg: "bg-indigo-500/70", border: "border-indigo-400", text: "text-indigo-300" },
  "Auth Service": { bg: "bg-emerald-500/70", border: "border-emerald-400", text: "text-emerald-300" },
  "Payment Service": { bg: "bg-amber-500/70", border: "border-amber-400", text: "text-amber-300" },
  "Postgres DB": { bg: "bg-rose-500/70", border: "border-rose-400", text: "text-rose-300" },
};

// --- Hardcoded sample trace data representing a realistic distributed checkout trace ---
const SAMPLE_TRACE: TraceSpan[] = [
  {
    id: "span-1",
    service: "API Gateway",
    operation: "POST /api/checkout",
    startMs: 0,
    durationMs: 320,
    parentId: null,
    statusCode: 200,
  },
  {
    id: "span-2",
    service: "Auth Service",
    operation: "ValidateToken",
    startMs: 5,
    durationMs: 45,
    parentId: "span-1",
    statusCode: 200,
  },
  {
    id: "span-3",
    service: "Auth Service",
    operation: "RefreshSession",
    startMs: 52,
    durationMs: 18,
    parentId: "span-2",
    statusCode: 200,
  },
  {
    id: "span-4",
    service: "Payment Service",
    operation: "ProcessPayment",
    startMs: 75,
    durationMs: 210,
    parentId: "span-1",
    statusCode: 200,
  },
  {
    id: "span-5",
    service: "Payment Service",
    operation: "FraudCheck",
    startMs: 80,
    durationMs: 55,
    parentId: "span-4",
    statusCode: 200,
  },
  {
    id: "span-6",
    service: "Postgres DB",
    operation: "SELECT user_payment_methods",
    startMs: 140,
    durationMs: 30,
    parentId: "span-4",
    statusCode: 200,
  },
  {
    id: "span-7",
    service: "Postgres DB",
    operation: "INSERT transactions",
    startMs: 175,
    durationMs: 45,
    parentId: "span-4",
    statusCode: 200,
  },
  {
    id: "span-8",
    service: "Payment Service",
    operation: "SendConfirmation",
    startMs: 225,
    durationMs: 50,
    parentId: "span-4",
    statusCode: 200,
  },
  {
    id: "span-9",
    service: "Postgres DB",
    operation: "UPDATE order_status",
    startMs: 290,
    durationMs: 22,
    parentId: "span-1",
    statusCode: 200,
  },
];

// --- Timeout simulation data: culprit span is "INSERT transactions" (span-7) which blocks ---
const TIMEOUT_TRACE: TraceSpan[] = [
  {
    id: "span-1",
    service: "API Gateway",
    operation: "POST /api/checkout",
    startMs: 0,
    durationMs: 5000,
    parentId: null,
    statusCode: 504,
  },
  {
    id: "span-2",
    service: "Auth Service",
    operation: "ValidateToken",
    startMs: 5,
    durationMs: 45,
    parentId: "span-1",
    statusCode: 200,
  },
  {
    id: "span-3",
    service: "Auth Service",
    operation: "RefreshSession",
    startMs: 52,
    durationMs: 18,
    parentId: "span-2",
    statusCode: 200,
  },
  {
    id: "span-4",
    service: "Payment Service",
    operation: "ProcessPayment",
    startMs: 75,
    durationMs: 4900,
    parentId: "span-1",
    statusCode: 504,
  },
  {
    id: "span-5",
    service: "Payment Service",
    operation: "FraudCheck",
    startMs: 80,
    durationMs: 55,
    parentId: "span-4",
    statusCode: 200,
  },
  {
    id: "span-6",
    service: "Postgres DB",
    operation: "SELECT user_payment_methods",
    startMs: 140,
    durationMs: 30,
    parentId: "span-4",
    statusCode: 200,
  },
  {
    id: "span-7",
    service: "Postgres DB",
    operation: "INSERT transactions",
    startMs: 175,
    durationMs: 4750,
    parentId: "span-4",
    statusCode: 504,
  },
  {
    id: "span-8",
    service: "Payment Service",
    operation: "SendConfirmation",
    startMs: 4930,
    durationMs: 50,
    parentId: "span-4",
    statusCode: 503,
  },
  {
    id: "span-9",
    service: "Postgres DB",
    operation: "UPDATE order_status",
    startMs: 4985,
    durationMs: 15,
    parentId: "span-1",
    statusCode: 500,
  },
];

// Critical path span IDs in timeout scenario (longest blocking chain)
const CRITICAL_PATH_IDS = ["span-1", "span-4", "span-7"];
const CULPRIT_SPAN_ID = "span-7";

// --- Hardcoded metadata per span ---
const SPAN_METADATA: Record<string, SpanMetadata> = {
  "span-1": {
    httpHeaders: {
      "content-type": "application/json",
      "x-request-id": "req-a1b2c3d4",
      "x-forwarded-for": "203.0.113.42",
      authorization: "Bearer eyJhbG...truncated",
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    },
    attributes: {
      "http.method": "POST",
      "http.url": "/api/checkout",
      "http.scheme": "https",
      "net.host.name": "api.telemetrylab.dev",
      "net.host.port": 443,
      "http.request_content_length": 1248,
    },
  },
  "span-2": {
    httpHeaders: {
      "content-type": "application/json",
      "x-correlation-id": "req-a1b2c3d4",
      authorization: "Bearer eyJhbG...truncated",
    },
    attributes: {
      "rpc.system": "grpc",
      "rpc.service": "auth.TokenService",
      "rpc.method": "Validate",
      "auth.token_type": "jwt",
      "auth.issuer": "supabase",
    },
  },
  "span-3": {
    httpHeaders: {
      "content-type": "application/json",
      "x-correlation-id": "req-a1b2c3d4",
    },
    attributes: {
      "rpc.system": "grpc",
      "rpc.service": "auth.SessionService",
      "rpc.method": "Refresh",
      "session.ttl_seconds": 3600,
      "session.refreshed": true,
    },
  },
  "span-4": {
    httpHeaders: {
      "content-type": "application/json",
      "x-correlation-id": "req-a1b2c3d4",
      "x-idempotency-key": "idem-xyz-789",
    },
    attributes: {
      "rpc.system": "grpc",
      "rpc.service": "payment.PaymentService",
      "rpc.method": "Process",
      "payment.amount_cents": 4999,
      "payment.currency": "USD",
      "payment.method": "card",
    },
  },
  "span-5": {
    httpHeaders: {
      "content-type": "application/json",
      "x-correlation-id": "req-a1b2c3d4",
    },
    attributes: {
      "fraud.risk_score": 0.12,
      "fraud.model_version": "v2.3.1",
      "fraud.rules_evaluated": 14,
      "fraud.result": "pass",
    },
  },
  "span-6": {
    httpHeaders: {},
    attributes: {
      "db.system": "postgresql",
      "db.name": "payments_db",
      "db.statement": "SELECT * FROM user_payment_methods WHERE user_id = $1",
      "db.operation": "SELECT",
      "db.rows_affected": 3,
    },
  },
  "span-7": {
    httpHeaders: {},
    attributes: {
      "db.system": "postgresql",
      "db.name": "payments_db",
      "db.statement": "INSERT INTO transactions (id, user_id, amount, status) VALUES ($1, $2, $3, $4)",
      "db.operation": "INSERT",
      "db.rows_affected": 1,
    },
  },
  "span-8": {
    httpHeaders: {
      "content-type": "application/json",
      "x-correlation-id": "req-a1b2c3d4",
    },
    attributes: {
      "messaging.system": "kafka",
      "messaging.destination": "order.confirmations",
      "messaging.message_id": "msg-456def",
      "messaging.payload_size_bytes": 512,
    },
  },
  "span-9": {
    httpHeaders: {},
    attributes: {
      "db.system": "postgresql",
      "db.name": "orders_db",
      "db.statement": "UPDATE orders SET status = 'completed' WHERE id = $1",
      "db.operation": "UPDATE",
      "db.rows_affected": 1,
    },
  },
};

// Error events shown during timeout simulation for specific spans
const TIMEOUT_ERROR_EVENTS: Record<string, Array<{ name: string; message: string; timestamp: string }>> = {
  "span-1": [
    { name: "GatewayTimeout", message: "Upstream service did not respond within 5000ms", timestamp: "2024-01-15T10:23:05.000Z" },
  ],
  "span-4": [
    { name: "DeadlineExceeded", message: "gRPC deadline exceeded waiting for downstream dependency", timestamp: "2024-01-15T10:23:04.975Z" },
  ],
  "span-7": [
    { name: "LockTimeout", message: "PostgreSQL lock wait timeout: could not obtain lock on row in relation \"transactions\"", timestamp: "2024-01-15T10:23:04.925Z" },
    { name: "ConnectionPoolExhausted", message: "All 20 connections in pool are occupied; query queued for 4200ms", timestamp: "2024-01-15T10:23:00.175Z" },
  ],
  "span-8": [
    { name: "ServiceUnavailable", message: "Kafka producer: broker not available (retries exhausted)", timestamp: "2024-01-15T10:23:04.930Z" },
  ],
};

export default function TraceWaterfallPage() {
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null);
  const [timeoutMode, setTimeoutMode] = useState(false);

  const activeTrace = timeoutMode ? TIMEOUT_TRACE : SAMPLE_TRACE;

  const totalDurationMs = useMemo(() => {
    const maxEnd = Math.max(...activeTrace.map((s) => s.startMs + s.durationMs));
    return maxEnd;
  }, [activeTrace]);

  // Generate timing markers along horizontal axis
  const timeMarkers = useMemo(() => {
    const step = totalDurationMs <= 100 ? 10 : totalDurationMs <= 500 ? 50 : totalDurationMs <= 1000 ? 100 : 500;
    const markers: number[] = [];
    for (let t = 0; t <= totalDurationMs; t += step) {
      markers.push(t);
    }
    if (markers[markers.length - 1] !== totalDurationMs) {
      markers.push(totalDurationMs);
    }
    return markers;
  }, [totalDurationMs]);

  // Unique services for the legend
  const services = useMemo(
    () => Array.from(new Set(activeTrace.map((s) => s.service))),
    [activeTrace]
  );

  const selectedSpan = activeTrace.find((s) => s.id === selectedSpanId) ?? null;
  const selectedMetadata = selectedSpanId ? SPAN_METADATA[selectedSpanId] : null;

  // In timeout mode, show error events for the selected span
  const selectedErrorEvents = useMemo(() => {
    if (!timeoutMode || !selectedSpanId) return undefined;
    return TIMEOUT_ERROR_EVENTS[selectedSpanId];
  }, [timeoutMode, selectedSpanId]);

  return (
    <div className="p-6 md:p-10 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold mb-2">Trace Waterfall Explorer</h1>
      <p className="text-muted mb-6">
        Visualize distributed traces as a waterfall timeline to understand
        service dependencies and identify latency bottlenecks.
      </p>

      {/* Timeout Simulation Toggle */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={() => {
            setTimeoutMode((prev) => !prev);
            setSelectedSpanId(null);
          }}
          className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-md border font-mono text-sm transition-all ${
            timeoutMode
              ? "bg-red-500/20 border-red-500 text-red-300 shadow-[0_0_12px_rgba(239,68,68,0.3)]"
              : "bg-card border-border text-muted hover:border-muted hover:text-card-foreground"
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${timeoutMode ? "bg-red-400 animate-pulse" : "bg-muted"}`} />
          Simulate 504 Timeout
        </button>
        {timeoutMode && (
          <span className="text-xs text-red-400 font-mono animate-pulse">
            ● Critical path highlighted — culprit span identified
          </span>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 mb-6">
        {services.map((service) => {
          const colors = SERVICE_COLORS[service];
          return (
            <div key={service} className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-sm ${colors?.bg ?? "bg-neutral-500/70"}`}
              />
              <span className="text-sm text-muted">{service}</span>
            </div>
          );
        })}
        {timeoutMode && (
          <>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-sm border-2 border-yellow-400 bg-yellow-400/20" />
              <span className="text-sm text-yellow-400">Critical Path</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-sm bg-red-500 animate-pulse" />
              <span className="text-sm text-red-400">Culprit Span</span>
            </div>
          </>
        )}
      </div>

      {/* Waterfall Chart */}
      <div className="rounded-lg border border-border bg-card p-5 overflow-x-auto">
        <h2 className="text-base font-semibold text-card-foreground mb-4">
          Distributed Trace — POST /api/checkout
          {timeoutMode && (
            <span className="ml-3 text-xs font-mono text-red-400 bg-red-500/10 px-2 py-0.5 rounded">
              504 GATEWAY TIMEOUT
            </span>
          )}
        </h2>

        {/* Timing axis */}
        <div className="relative ml-[180px] mb-1 h-6">
          {timeMarkers.map((ms) => {
            const leftPercent = (ms / totalDurationMs) * 100;
            return (
              <span
                key={ms}
                className="absolute text-[10px] font-mono text-muted -translate-x-1/2"
                style={{ left: `${leftPercent}%` }}
              >
                {ms}ms
              </span>
            );
          })}
        </div>

        {/* Marker grid lines */}
        <div className="relative ml-[180px] h-0 mb-0">
          {timeMarkers.map((ms) => {
            const leftPercent = (ms / totalDurationMs) * 100;
            return (
              <span
                key={`line-${ms}`}
                className="absolute top-0 w-px bg-border/50"
                style={{
                  left: `${leftPercent}%`,
                  height: `${activeTrace.length * 44}px`,
                }}
              />
            );
          })}
        </div>

        {/* Span rows */}
        <div className="space-y-1">
          {activeTrace.map((span) => {
            const leftPercent = (span.startMs / totalDurationMs) * 100;
            const widthPercent = (span.durationMs / totalDurationMs) * 100;
            const colors = SERVICE_COLORS[span.service] ?? {
              bg: "bg-neutral-500/70",
              border: "border-neutral-400",
              text: "text-neutral-300",
            };

            const isSelected = span.id === selectedSpanId;
            const isCriticalPath = timeoutMode && CRITICAL_PATH_IDS.includes(span.id);
            const isCulprit = timeoutMode && span.id === CULPRIT_SPAN_ID;

            // Determine bar styling based on mode
            let barBg = colors.bg;
            let barBorder = colors.border;
            let extraClasses = "";

            if (isCulprit) {
              barBg = "bg-red-600";
              barBorder = "border-red-400";
              extraClasses = "animate-pulse shadow-[0_0_16px_rgba(239,68,68,0.6)]";
            } else if (isCriticalPath) {
              barBorder = "border-yellow-400";
              extraClasses = "shadow-[0_0_8px_rgba(234,179,8,0.3)]";
            }

            return (
              <div
                key={span.id}
                className={`flex items-center h-10 group cursor-pointer rounded transition-colors ${
                  isSelected ? "bg-white/5" : "hover:bg-white/[0.02]"
                }`}
                onClick={() => setSelectedSpanId(span.id === selectedSpanId ? null : span.id)}
              >
                {/* Service + Operation label */}
                <div className="w-[180px] shrink-0 pr-3 text-right">
                  <span className={`text-xs font-mono ${isCulprit ? "text-red-400 font-bold" : colors.text}`}>
                    {span.operation}
                  </span>
                </div>

                {/* Gantt bar area */}
                <div className="flex-1 relative h-7">
                  <div
                    className={`absolute top-1 h-5 rounded ${barBg} border ${barBorder} flex items-center px-2 min-w-[2px] transition-opacity group-hover:opacity-100 opacity-90 ${extraClasses}`}
                    style={{
                      left: `${leftPercent}%`,
                      width: `${Math.max(widthPercent, 0.5)}%`,
                    }}
                  >
                    <span className="text-[10px] font-mono text-white whitespace-nowrap overflow-hidden">
                      {span.durationMs}ms
                      {isCulprit && " ⚠ CULPRIT"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom axis label */}
        <div className="ml-[180px] mt-3 border-t border-border pt-2">
          <p className="text-xs text-muted text-center font-mono">
            Elapsed Time (milliseconds) — Total: {totalDurationMs}ms
          </p>
        </div>
      </div>

      {/* Span Metadata Panel */}
      {selectedSpan && selectedMetadata && (
        <div className="mt-4 rounded-lg border border-border bg-card p-5 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-card-foreground font-mono">
              Span Details — {selectedSpan.operation}
            </h3>
            <button
              onClick={() => setSelectedSpanId(null)}
              className="text-muted hover:text-card-foreground text-sm px-2 py-1 rounded border border-border hover:border-muted transition-colors"
            >
              ✕ Close
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Left: Basic info + Attributes */}
            <div className="space-y-4">
              {/* Basic Info */}
              <div>
                <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">
                  Span Info
                </h4>
                <div className="space-y-1.5 text-sm font-mono">
                  <div className="flex justify-between">
                    <span className="text-muted">Service</span>
                    <span className="text-card-foreground">{selectedSpan.service}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Operation</span>
                    <span className="text-card-foreground">{selectedSpan.operation}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Start Time</span>
                    <span className="text-card-foreground">{selectedSpan.startMs}ms</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Duration</span>
                    <span className="text-card-foreground">{selectedSpan.durationMs}ms</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Status Code</span>
                    <span
                      className={`${
                        selectedSpan.statusCode >= 500
                          ? "text-red-400"
                          : selectedSpan.statusCode >= 400
                          ? "text-amber-400"
                          : "text-emerald-400"
                      }`}
                    >
                      {selectedSpan.statusCode}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Span ID</span>
                    <span className="text-card-foreground">{selectedSpan.id}</span>
                  </div>
                  {selectedSpan.parentId && (
                    <div className="flex justify-between">
                      <span className="text-muted">Parent ID</span>
                      <span className="text-card-foreground">{selectedSpan.parentId}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Span Attributes */}
              <div>
                <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">
                  Span Attributes
                </h4>
                <div className="space-y-1 text-sm font-mono bg-black/20 rounded p-3 max-h-48 overflow-y-auto">
                  {Object.entries(selectedMetadata.attributes).map(([key, value]) => (
                    <div key={key} className="flex gap-2">
                      <span className="text-indigo-300 shrink-0">{key}:</span>
                      <span className="text-card-foreground break-all">{String(value)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: HTTP Headers + Error Events */}
            <div className="space-y-4">
              {/* HTTP Headers */}
              {Object.keys(selectedMetadata.httpHeaders).length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">
                    HTTP Headers
                  </h4>
                  <div className="space-y-1 text-sm font-mono bg-black/20 rounded p-3 max-h-48 overflow-y-auto">
                    {Object.entries(selectedMetadata.httpHeaders).map(([key, value]) => (
                      <div key={key} className="flex gap-2">
                        <span className="text-emerald-300 shrink-0">{key}:</span>
                        <span className="text-card-foreground break-all">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Error Events */}
              {selectedErrorEvents && selectedErrorEvents.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-red-400 uppercase tracking-wide mb-2">
                    ⚠ Error Events
                  </h4>
                  <div className="space-y-2">
                    {selectedErrorEvents.map((event, idx) => (
                      <div
                        key={idx}
                        className="text-sm font-mono bg-red-500/10 border border-red-500/30 rounded p-3"
                      >
                        <div className="flex justify-between items-start mb-1">
                          <span className="text-red-300 font-semibold">{event.name}</span>
                          <span className="text-[10px] text-muted">{event.timestamp}</span>
                        </div>
                        <p className="text-red-200/80 text-xs">{event.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* No error events in normal mode */}
              {(!selectedErrorEvents || selectedErrorEvents.length === 0) && (
                <div>
                  <h4 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">
                    Error Events
                  </h4>
                  <p className="text-sm text-muted font-mono italic">No error events recorded</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Trace metadata summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
        <div className="rounded-lg border border-border bg-card p-4 text-center">
          <p className="text-sm text-muted mb-1">Total Spans</p>
          <p className="text-xl font-mono font-bold text-card-foreground">
            {activeTrace.length}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 text-center">
          <p className="text-sm text-muted mb-1">Services</p>
          <p className="text-xl font-mono font-bold text-card-foreground">
            {services.length}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 text-center">
          <p className="text-sm text-muted mb-1">Total Duration</p>
          <p className={`text-xl font-mono font-bold ${timeoutMode ? "text-red-400" : "text-accent"}`}>
            {totalDurationMs}ms
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 text-center">
          <p className="text-sm text-muted mb-1">Root Span</p>
          <p className="text-sm font-mono font-bold text-card-foreground">
            {activeTrace[0]?.operation ?? "—"}
          </p>
        </div>
      </div>
    </div>
  );
}
