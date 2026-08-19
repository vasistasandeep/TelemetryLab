"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const playgroundTools = [
  {
    name: "OTel Pipeline Builder",
    href: "/playground/otel-builder",
    icon: "⚙️",
  },
  {
    name: "Cardinality Simulator",
    href: "/playground/cardinality-simulator",
    icon: "📊",
  },
  {
    name: "Trace Waterfall",
    href: "/playground/trace-waterfall",
    icon: "🌊",
  },
  {
    name: "SLO Calculator",
    href: "/playground/slo-calculator",
    icon: "🎯",
  },
];

export default function PlaygroundLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex flex-col md:flex-row min-h-screen">
      {/* Sidebar for desktop */}
      <aside className="hidden md:flex md:flex-col md:w-64 border-r border-border bg-surface shrink-0">
        <div className="p-4 border-b border-border">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
            Playground
          </h2>
        </div>
        <nav className="flex flex-col gap-1 p-2">
          {playgroundTools.map((tool) => {
            const isActive = pathname === tool.href;
            return (
              <Link
                key={tool.href}
                href={tool.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-accent/10 text-accent border border-accent/20"
                    : "text-muted hover:text-foreground hover:bg-card"
                }`}
              >
                <span className="text-base">{tool.icon}</span>
                <span>{tool.name}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Horizontal tabs for mobile */}
      <nav className="md:hidden flex overflow-x-auto border-b border-border bg-surface">
        {playgroundTools.map((tool) => {
          const isActive = pathname === tool.href;
          return (
            <Link
              key={tool.href}
              href={tool.href}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                isActive
                  ? "border-accent text-accent"
                  : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              <span>{tool.icon}</span>
              <span>{tool.name}</span>
            </Link>
          );
        })}
      </nav>

      {/* Main content area */}
      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
