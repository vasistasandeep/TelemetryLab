"use client";

import Link from "next/link";

const playgroundTools = [
  {
    name: "OTel Pipeline Builder",
    href: "/playground/otel-builder",
    icon: "⚙️",
    description:
      "Drag-and-drop OpenTelemetry Collector pipeline builder with real-time YAML generation.",
  },
  {
    name: "Cardinality Simulator",
    href: "/playground/cardinality-simulator",
    icon: "📊",
    description:
      "Simulate metric cardinality explosion and visualize RAM/cost impact.",
  },
  {
    name: "Trace Waterfall",
    href: "/playground/trace-waterfall",
    icon: "🌊",
    description:
      "Explore distributed traces as a waterfall timeline across multiple services.",
  },
  {
    name: "SLO Calculator",
    href: "/playground/slo-calculator",
    icon: "🎯",
    description:
      "Calculate error budgets and multi-window burn rate alerting thresholds.",
  },
];

export default function PlaygroundPage() {
  return (
    <div className="p-6 md:p-10 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-2">Observability Playground</h1>
      <p className="text-muted mb-8">
        Interactive tools for exploring distributed observability concepts — no
        infrastructure required.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {playgroundTools.map((tool) => (
          <Link
            key={tool.href}
            href={tool.href}
            className="group block rounded-lg border border-border bg-card p-5 transition-colors hover:border-accent/40 hover:bg-card/80"
          >
            <div className="flex items-center gap-3 mb-2">
              <span className="text-2xl">{tool.icon}</span>
              <h2 className="text-base font-semibold text-card-foreground group-hover:text-accent transition-colors">
                {tool.name}
              </h2>
            </div>
            <p className="text-sm text-muted">{tool.description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
