"use client";

interface SkeletonProps {
  /** Additional CSS classes */
  className?: string;
  /** Width (Tailwind class or inline) */
  width?: string;
  /** Height (Tailwind class or inline) */
  height?: string;
}

/**
 * Reusable skeleton loader with dark theme pulse animation.
 * Animates from neutral-800 to neutral-700 to indicate loading state.
 *
 * @example
 * <Skeleton className="h-4 w-48" />
 * <Skeleton className="h-24 w-full rounded-lg" />
 */
export function Skeleton({ className = "", width, height }: SkeletonProps) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={`animate-pulse rounded-md bg-neutral-800 ${className}`}
      style={{
        ...(width ? { width } : {}),
        ...(height ? { height } : {}),
      }}
    />
  );
}
