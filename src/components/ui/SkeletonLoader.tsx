"use client";

interface SkeletonLoaderProps {
  /** Number of lines to render */
  lines?: number;
  /** Whether to show a header-sized block at the top */
  showHeader?: boolean;
  /** Additional CSS classes for the container */
  className?: string;
}

/**
 * Dark-themed skeleton loader with shimmer animation for diagnosis loading state.
 * Uses a gradient sweep to simulate content loading, consistent with
 * the dark-mode-first theme (neutral-900/800 backgrounds).
 *
 * @example
 * <SkeletonLoader lines={4} showHeader />
 * <SkeletonLoader lines={2} className="mt-4" />
 */
export function SkeletonLoader({
  lines = 3,
  showHeader = false,
  className = "",
}: SkeletonLoaderProps) {
  return (
    <div
      role="status"
      aria-label="Loading content"
      className={`flex flex-col gap-3 ${className}`}
    >
      {showHeader && (
        <div className="skeleton-shimmer h-6 w-2/5 rounded-md bg-neutral-800" />
      )}
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="skeleton-shimmer h-4 rounded-md bg-neutral-800"
          style={{ width: `${85 - i * 10}%` }}
        />
      ))}

      {/* Inline shimmer keyframes using a style tag scoped via class */}
      <style>{`
        .skeleton-shimmer {
          position: relative;
          overflow: hidden;
        }
        .skeleton-shimmer::after {
          content: "";
          position: absolute;
          inset: 0;
          background: linear-gradient(
            90deg,
            transparent 0%,
            rgba(255, 255, 255, 0.04) 40%,
            rgba(255, 255, 255, 0.08) 50%,
            rgba(255, 255, 255, 0.04) 60%,
            transparent 100%
          );
          animation: shimmer 1.8s ease-in-out infinite;
        }
        @keyframes shimmer {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
      `}</style>
    </div>
  );
}
