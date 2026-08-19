"use client";

import { useState, useMemo } from "react";
import {
  calculateCardinality,
  type CardinalityInputs,
} from "@/lib/cardinality";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

/** Label metadata for display */
const LABEL_INFO: {
  key: keyof CardinalityInputs["labels"];
  name: string;
  cardinality: string;
  description: string;
}[] = [
  {
    key: "user_id",
    name: "user_id",
    cardinality: "~100K",
    description: "Unique user identifiers per service",
  },
  {
    key: "order_id",
    name: "order_id",
    cardinality: "~1M",
    description: "Unique order/transaction IDs",
  },
  {
    key: "region",
    name: "region",
    cardinality: "~20",
    description: "Cloud regions / availability zones",
  },
  {
    key: "status_code",
    name: "status_code",
    cardinality: "~5",
    description: "HTTP response status code classes",
  },
];

function formatNumber(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatCost(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  return `$${n.toFixed(2)}`;
}

function formatRAM(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(2)} MB`;
}

function getSeverityColor(totalSeries: number): string {
  if (totalSeries > 10_000_000) return "text-status-critical";
  if (totalSeries > 100_000) return "text-status-warning";
  return "text-status-healthy";
}

export default function CardinalitySimulatorPage() {
  const [microservices, setMicroservices] = useState(5);
  const [baseRPS, setBaseRPS] = useState(1000);
  const [labels, setLabels] = useState<CardinalityInputs["labels"]>({
    user_id: false,
    order_id: false,
    region: false,
    status_code: false,
  });

  const result = useMemo(
    () =>
      calculateCardinality({
        microservices,
        baseRPS,
        labels,
      }),
    [microservices, baseRPS, labels]
  );

  function toggleLabel(key: keyof CardinalityInputs["labels"]) {
    setLabels((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold font-mono tracking-tight">
          Cardinality &amp; Cost Explosion Simulator
        </h1>
        <p className="mt-2 text-sm text-muted max-w-2xl">
          Explore how high-cardinality labels multiply active metric series,
          driving RAM usage and cloud billing costs exponentially. Adjust
          parameters below to see the impact in real time.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left panel: Controls */}
        <div className="lg:col-span-1 space-y-6">
          {/* Microservices slider */}
          <div className="rounded-lg border border-border bg-card p-5">
            <label
              htmlFor="microservices-slider"
              className="block text-sm font-medium text-card-foreground mb-1"
            >
              Number of Microservices
            </label>
            <p className="text-xs text-muted mb-3">
              How many services emit metrics
            </p>
            <div className="flex items-center gap-3">
              <input
                id="microservices-slider"
                type="range"
                min={1}
                max={100}
                value={microservices}
                onChange={(e) => setMicroservices(Number(e.target.value))}
                className="flex-1 h-2 rounded-full appearance-none bg-white/10 accent-accent cursor-pointer"
                aria-valuenow={microservices}
                aria-valuemin={1}
                aria-valuemax={100}
              />
              <span className="font-mono text-sm text-accent w-10 text-right tabular-nums">
                {microservices}
              </span>
            </div>
          </div>

          {/* Base RPS slider */}
          <div className="rounded-lg border border-border bg-card p-5">
            <label
              htmlFor="rps-slider"
              className="block text-sm font-medium text-card-foreground mb-1"
            >
              Base Requests Per Second
            </label>
            <p className="text-xs text-muted mb-3">
              Baseline request rate across all services
            </p>
            <div className="flex items-center gap-3">
              <input
                id="rps-slider"
                type="range"
                min={10}
                max={100000}
                step={10}
                value={baseRPS}
                onChange={(e) => setBaseRPS(Number(e.target.value))}
                className="flex-1 h-2 rounded-full appearance-none bg-white/10 accent-accent cursor-pointer"
                aria-valuenow={baseRPS}
                aria-valuemin={10}
                aria-valuemax={100000}
              />
              <span className="font-mono text-sm text-accent w-16 text-right tabular-nums">
                {formatNumber(baseRPS)}
              </span>
            </div>
          </div>

          {/* Dynamic Labels toggles */}
          <div className="rounded-lg border border-border bg-card p-5">
            <h2 className="text-sm font-medium text-card-foreground mb-1">
              Dynamic Labels
            </h2>
            <p className="text-xs text-muted mb-4">
              Toggle high-cardinality labels to see series explosion
            </p>
            <div className="space-y-3">
              {LABEL_INFO.map((label) => (
                <div
                  key={label.key}
                  className="flex items-center justify-between"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm text-card-foreground">
                        {label.name}
                      </span>
                      <span className="text-xs px-1.5 py-0.5 rounded bg-white/5 text-muted">
                        {label.cardinality}
                      </span>
                    </div>
                    <p className="text-xs text-muted mt-0.5 truncate">
                      {label.description}
                    </p>
                  </div>
                  <button
                    role="switch"
                    aria-checked={labels[label.key]}
                    aria-label={`Toggle ${label.name} label`}
                    onClick={() => toggleLabel(label.key)}
                    className={`relative ml-3 shrink-0 h-6 w-11 rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 focus:ring-offset-background ${
                      labels[label.key] ? "bg-accent" : "bg-white/10"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
                        labels[label.key] ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right panel: Results */}
        <div className="lg:col-span-2 space-y-6">
          {/* Primary metric: Total Active Series */}
          <div className="rounded-lg border border-border bg-card p-6">
            <h2 className="text-xs font-mono uppercase tracking-wider text-muted mb-2">
              Total Active Series
            </h2>
            <p
              className={`text-4xl sm:text-5xl font-bold font-mono tabular-nums ${getSeverityColor(result.totalActiveSeries)}`}
            >
              {formatNumber(result.totalActiveSeries)}
            </p>
            <p className="mt-2 text-xs text-muted">
              {result.totalActiveSeries.toLocaleString()} series tracked in
              Prometheus TSDB
            </p>
          </div>

          {/* Secondary metrics row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* RAM Usage */}
            <div className="rounded-lg border border-border bg-card p-5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-muted mb-2">
                Estimated RAM Usage
              </h3>
              <p className="text-2xl font-bold font-mono tabular-nums text-card-foreground">
                {formatRAM(result.ramUsageMB)}
              </p>
              <p className="mt-1 text-xs text-muted">
                ~2KB per active series in memory
              </p>
            </div>

            {/* Monthly Cost */}
            <div className="rounded-lg border border-border bg-card p-5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-muted mb-2">
                Est. Monthly Cost
              </h3>
              <p className="text-2xl font-bold font-mono tabular-nums text-card-foreground">
                {formatCost(result.estimatedMonthlyCostUSD)}
              </p>
              <p className="mt-1 text-xs text-muted">
                Exponential pricing model (×1.2 exponent)
              </p>
            </div>
          </div>

          {/* Explanation panel */}
          <div className="rounded-lg border border-border bg-card p-5">
            <h3 className="text-sm font-medium text-card-foreground mb-3">
              How It Works
            </h3>
            <div className="text-xs text-muted space-y-2">
              <p>
                <span className="text-card-foreground font-medium">
                  Formula:
                </span>{" "}
                Total Active Series = Microservices × ∏(active label
                cardinalities)
              </p>
              <p>
                <span className="text-card-foreground font-medium">
                  RAM:
                </span>{" "}
                series × 2KB (Prometheus TSDB memory per series)
              </p>
              <p>
                <span className="text-card-foreground font-medium">
                  Cost:
                </span>{" "}
                $0.10 × (series / 1000)^1.2 — models super-linear cloud vendor
                pricing
              </p>
              <div className="border-t border-border pt-2 mt-3">
                <p className="text-card-foreground font-medium mb-1">
                  Label Cardinalities:
                </p>
                <ul className="grid grid-cols-2 gap-1">
                  <li>
                    <code className="font-mono text-accent">user_id</code>:{" "}
                    ~100,000 unique values
                  </li>
                  <li>
                    <code className="font-mono text-accent">order_id</code>:{" "}
                    ~1,000,000 unique values
                  </li>
                  <li>
                    <code className="font-mono text-accent">region</code>: ~20
                    zones
                  </li>
                  <li>
                    <code className="font-mono text-accent">status_code</code>:
                    ~5 classes
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* RAM Usage Line Chart */}
          <div className="rounded-lg border border-border bg-card p-5">
            <h3 className="text-xs font-mono uppercase tracking-wider text-muted mb-4">
              RAM Usage vs. Active Series
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={result.chartData}
                  margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                  <XAxis
                    dataKey="series"
                    stroke="#a3a3a3"
                    tick={{ fill: "#a3a3a3", fontSize: 11 }}
                    tickFormatter={(value: number) => formatNumber(value)}
                    label={{
                      value: "Active Series",
                      position: "insideBottomRight",
                      offset: -5,
                      fill: "#a3a3a3",
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    stroke="#a3a3a3"
                    tick={{ fill: "#a3a3a3", fontSize: 11 }}
                    tickFormatter={(value: number) =>
                      value >= 1024
                        ? `${(value / 1024).toFixed(1)} GB`
                        : `${value} MB`
                    }
                    label={{
                      value: "RAM",
                      angle: -90,
                      position: "insideLeft",
                      fill: "#a3a3a3",
                      fontSize: 11,
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#171717",
                      border: "1px solid #27272a",
                      borderRadius: "8px",
                      color: "#fafafa",
                      fontSize: 12,
                    }}
                    labelFormatter={(value) =>
                      `Series: ${formatNumber(Number(value))}`
                    }
                    formatter={(value) => [
                      formatRAM(Number(value)),
                      "RAM Usage",
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="ram"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ fill: "#10b981", r: 3 }}
                    activeDot={{ r: 5, fill: "#10b981" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Monthly Cost Line Chart */}
          <div className="rounded-lg border border-border bg-card p-5">
            <h3 className="text-xs font-mono uppercase tracking-wider text-muted mb-4">
              Estimated Monthly Cost vs. Active Series
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={result.chartData}
                  margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                  <XAxis
                    dataKey="series"
                    stroke="#a3a3a3"
                    tick={{ fill: "#a3a3a3", fontSize: 11 }}
                    tickFormatter={(value: number) => formatNumber(value)}
                    label={{
                      value: "Active Series",
                      position: "insideBottomRight",
                      offset: -5,
                      fill: "#a3a3a3",
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    stroke="#a3a3a3"
                    tick={{ fill: "#a3a3a3", fontSize: 11 }}
                    tickFormatter={(value: number) => formatCost(value)}
                    label={{
                      value: "$/month",
                      angle: -90,
                      position: "insideLeft",
                      fill: "#a3a3a3",
                      fontSize: 11,
                    }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#171717",
                      border: "1px solid #27272a",
                      borderRadius: "8px",
                      color: "#fafafa",
                      fontSize: 12,
                    }}
                    labelFormatter={(value) =>
                      `Series: ${formatNumber(Number(value))}`
                    }
                    formatter={(value) => [
                      formatCost(Number(value)),
                      "Monthly Cost",
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="cost"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    dot={{ fill: "#f59e0b", r: 3 }}
                    activeDot={{ r: 5, fill: "#f59e0b" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
