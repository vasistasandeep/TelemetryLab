"use client";

interface TelemetryScanIndicatorProps {
  /** Label displayed alongside the animation */
  label?: string;
  /** Additional CSS classes for the container */
  className?: string;
}

/**
 * Animated telemetry scanning indicator displayed while the AI diagnosis
 * engine is actively processing a request. Combines a sweeping radar
 * animation with pulsing dots to represent data scanning activity.
 *
 * Uses the project's accent color (indigo) and dark theme variables.
 *
 * @example
 * <TelemetryScanIndicator />
 * <TelemetryScanIndicator label="Analyzing pipeline…" />
 */
export function TelemetryScanIndicator({
  label = "Scanning telemetry…",
  className = "",
}: TelemetryScanIndicatorProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`flex items-center gap-3 ${className}`}
    >
      {/* Radar sweep animation */}
      <div className="relative flex items-center justify-center w-10 h-10">
        {/* Outer ring */}
        <span className="absolute inset-0 rounded-full border border-accent/30" />
        {/* Sweep arm */}
        <span className="absolute inset-0 rounded-full origin-center animate-[spin_2s_linear_infinite]">
          <span
            className="absolute top-0 left-1/2 -translate-x-1/2 w-0.5 h-1/2 origin-bottom rounded-full"
            style={{
              background:
                "linear-gradient(to top, var(--accent), transparent)",
            }}
          />
        </span>
        {/* Center dot */}
        <span className="relative w-2 h-2 rounded-full bg-accent animate-pulse" />
      </div>

      {/* Scanning text with animated dots */}
      <div className="flex items-baseline gap-1">
        <span className="text-sm font-mono text-muted tracking-wide">
          {label}
        </span>
        <span className="flex gap-0.5">
          <span className="w-1 h-1 rounded-full bg-accent animate-[pulse_1.4s_ease-in-out_infinite]" />
          <span className="w-1 h-1 rounded-full bg-accent animate-[pulse_1.4s_ease-in-out_0.2s_infinite]" />
          <span className="w-1 h-1 rounded-full bg-accent animate-[pulse_1.4s_ease-in-out_0.4s_infinite]" />
        </span>
      </div>
    </div>
  );
}
