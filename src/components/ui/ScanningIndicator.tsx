"use client";

interface ScanningIndicatorProps {
  /** Optional label displayed below the animation */
  label?: string;
  /** Additional CSS classes for the container */
  className?: string;
}

/**
 * Animated telemetry scanning indicator.
 * Displays pulsing concentric signal rings to communicate
 * that the AI diagnosis engine is actively processing.
 */
export function ScanningIndicator({
  label = "Scanning telemetry…",
  className = "",
}: ScanningIndicatorProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={`flex flex-col items-center justify-center gap-4 ${className}`}
    >
      {/* Concentric pulse rings */}
      <div className="relative flex items-center justify-center w-20 h-20">
        {/* Outermost ring */}
        <span className="absolute inset-0 rounded-full border border-accent opacity-20 animate-[ping_2s_ease-in-out_infinite]" />
        {/* Middle ring */}
        <span className="absolute inset-2 rounded-full border border-accent opacity-40 animate-[ping_2s_ease-in-out_0.4s_infinite]" />
        {/* Inner ring */}
        <span className="absolute inset-4 rounded-full border border-accent opacity-60 animate-[ping_2s_ease-in-out_0.8s_infinite]" />
        {/* Center dot */}
        <span className="relative w-3 h-3 rounded-full bg-accent animate-pulse" />
      </div>

      {/* Label */}
      {label && (
        <p className="text-sm text-muted font-mono tracking-wide">{label}</p>
      )}
    </div>
  );
}
