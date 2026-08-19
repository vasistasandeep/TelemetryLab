"use client";

import { useState, useMemo } from "react";
import { calculateSLO } from "@/lib/slo";
import type { SLOInputs } from "@/lib/slo";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

const ROLLING_WINDOW_OPTIONS: Array<{ label: string; value: 7 | 30 | 90 }> = [
  { label: "7 days", value: 7 },
  { label: "30 days", value: 30 },
  { label: "90 days", value: 90 },
];

export default function SLOCalculatorPage() {
  const [sloTarget, setSloTarget] = useState(99.9);
  const [rollingWindowDays, setRollingWindowDays] = useState<7 | 30 | 90>(30);

  const inputs: SLOInputs = useMemo(
    () => ({ sloTarget, rollingWindowDays }),
    [sloTarget, rollingWindowDays]
  );

  const result = useMemo(() => calculateSLO(inputs), [inputs]);

  // Format downtime for display
  const downtimeDisplay = useMemo(() => {
    const minutes = result.allowableDowntimeMinutes;
    if (minutes >= 1440) {
      const days = minutes / 1440;
      return `${minutes.toFixed(2)} min (${days.toFixed(2)} days)`;
    }
    if (minutes >= 60) {
      const hours = minutes / 60;
      return `${minutes.toFixed(2)} min (${hours.toFixed(2)} hours)`;
    }
    return `${minutes.toFixed(2)} min`;
  }, [result.allowableDowntimeMinutes]);

  // Sample chart data for better performance (show every Nth point)
  const sampledChartData = useMemo(() => {
    const data = result.chartData;
    if (data.length <= 200) return data;
    const step = Math.ceil(data.length / 200);
    return data.filter((_, i) => i % step === 0 || i === data.length - 1);
  }, [result.chartData]);

  return (
    <div className="p-6 md:p-10 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-2">SLO Calculator</h1>
      <p className="text-muted mb-8">
        Calculate error budgets and visualize multi-window burn rate alerting
        thresholds for your SLI/SLO targets.
      </p>

      {/* Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        {/* SLO Target Slider */}
        <div className="rounded-lg border border-border bg-card p-5">
          <label className="block text-sm font-medium text-muted mb-3">
            SLO Target
          </label>
          <div className="flex items-center gap-4">
            <input
              type="range"
              min={99.0}
              max={99.99}
              step={0.01}
              value={sloTarget}
              onChange={(e) => setSloTarget(parseFloat(e.target.value))}
              className="flex-1 h-2 bg-border rounded-lg appearance-none cursor-pointer accent-accent"
            />
            <span className="text-lg font-mono font-semibold text-card-foreground min-w-[5.5rem] text-right">
              {sloTarget.toFixed(2)}%
            </span>
          </div>
        </div>

        {/* Rolling Window Selector */}
        <div className="rounded-lg border border-border bg-card p-5">
          <label className="block text-sm font-medium text-muted mb-3">
            Rolling Window
          </label>
          <div className="flex gap-2">
            {ROLLING_WINDOW_OPTIONS.map((option) => (
              <button
                key={option.value}
                onClick={() => setRollingWindowDays(option.value)}
                className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                  rollingWindowDays === option.value
                    ? "bg-accent text-white"
                    : "bg-surface border border-border text-muted hover:text-foreground hover:border-accent/40"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <div className="rounded-lg border border-border bg-card p-5 text-center">
          <p className="text-sm text-muted mb-1">Error Budget</p>
          <p className="text-2xl font-mono font-bold text-accent">
            {result.errorBudgetPercent.toFixed(3)}%
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-5 text-center">
          <p className="text-sm text-muted mb-1">Allowable Downtime</p>
          <p className="text-xl font-mono font-bold text-card-foreground">
            {downtimeDisplay}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-5 text-center">
          <p className="text-sm text-muted mb-1">Burn Rate Thresholds</p>
          <div className="flex justify-center gap-4 mt-1">
            <div>
              <p className="text-lg font-mono font-bold text-status-warning">
                {result.burnRateThresholds.shortWindow.burnRate}x
              </p>
              <p className="text-xs text-muted">
                {result.burnRateThresholds.shortWindow.hours}h window
              </p>
            </div>
            <div className="w-px bg-border" />
            <div>
              <p className="text-lg font-mono font-bold text-status-healthy">
                {result.burnRateThresholds.longWindow.burnRate}x
              </p>
              <p className="text-xs text-muted">
                {result.burnRateThresholds.longWindow.hours}h window
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Burn Rate Chart */}
      <div className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-base font-semibold text-card-foreground mb-4">
          Multi-Window Burn Rate Chart
        </h2>
        <p className="text-sm text-muted mb-4">
          Shows error budget depletion at normal (1x) burn rate vs. the 14.4x
          fast-burn alerting threshold over the {rollingWindowDays}-day window.
        </p>
        <div className="w-full h-[350px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={sampledChartData}
              margin={{ top: 10, right: 30, left: 10, bottom: 10 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis
                dataKey="hour"
                stroke="#a3a3a3"
                tick={{ fill: "#a3a3a3", fontSize: 12 }}
                label={{
                  value: "Hours",
                  position: "insideBottomRight",
                  offset: -5,
                  fill: "#a3a3a3",
                  fontSize: 12,
                }}
              />
              <YAxis
                stroke="#a3a3a3"
                tick={{ fill: "#a3a3a3", fontSize: 12 }}
                domain={[0, 100]}
                label={{
                  value: "Budget Remaining (%)",
                  angle: -90,
                  position: "insideLeft",
                  fill: "#a3a3a3",
                  fontSize: 12,
                }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#171717",
                  border: "1px solid #27272a",
                  borderRadius: "8px",
                  color: "#fafafa",
                }}
                labelFormatter={(value) => `Hour ${value}`}
              />
              <Legend
                wrapperStyle={{ color: "#a3a3a3", paddingTop: "10px" }}
              />
              <ReferenceLine
                y={0}
                stroke="#f43f5e"
                strokeDasharray="4 4"
                label={{
                  value: "Budget Exhausted",
                  position: "right",
                  fill: "#f43f5e",
                  fontSize: 11,
                }}
              />
              <Line
                type="monotone"
                dataKey="budgetRemaining"
                stroke="#6366f1"
                strokeWidth={2}
                dot={false}
                name="Normal (1x burn rate)"
              />
              <Line
                type="monotone"
                dataKey="threshold"
                stroke="#f59e0b"
                strokeWidth={2}
                dot={false}
                name="Fast Burn (14.4x)"
                strokeDasharray="5 3"
              />
              <ReferenceLine
                y={100 - (1 / rollingWindowDays / 24) * 100 * 14.4}
                stroke="#f59e0b"
                strokeDasharray="2 2"
                strokeOpacity={0.5}
              />
              <ReferenceLine
                y={100 - (6 / rollingWindowDays / 24) * 100 * 2}
                stroke="#10b981"
                strokeDasharray="2 2"
                strokeOpacity={0.5}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap gap-4 mt-4 text-xs text-muted">
          <div className="flex items-center gap-2">
            <span className="w-4 h-0.5 bg-[#f59e0b] inline-block" />
            <span>14.4x burn rate — alerts within 1 hour</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-4 h-0.5 bg-[#10b981] inline-block" />
            <span>2x burn rate — alerts within 6 hours</span>
          </div>
        </div>
      </div>
    </div>
  );
}
