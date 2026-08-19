import Link from "next/link";

export default function Home() {
  return (
    <main className="flex-1 flex flex-col items-center justify-center px-4 py-20">
      {/* Hero */}
      <div className="text-center max-w-3xl mx-auto space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-accent/30 bg-accent/5 text-xs font-mono text-accent">
          <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
          AI-Powered Observability Triage
        </div>

        <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight text-foreground">
          Debug Observability
          <br />
          <span className="text-accent">10x Faster</span>
        </h1>

        <p className="text-lg text-muted max-w-xl mx-auto">
          Interactive playgrounds for OTel pipelines, cardinality simulation,
          trace analysis, and SLO budgets — plus an AI triage engine that
          diagnoses your observability issues in seconds.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
          <Link
            href="/playground/otel-builder"
            className="px-6 py-3 rounded-lg bg-accent text-white font-semibold text-sm hover:bg-accent/90 transition-colors"
          >
            Try Playgrounds — Free
          </Link>
          <Link
            href="/diagnose"
            className="px-6 py-3 rounded-lg border border-border text-foreground font-semibold text-sm hover:bg-card transition-colors"
          >
            Run AI Diagnosis
          </Link>
        </div>
      </div>

      {/* Feature Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 max-w-5xl mx-auto mt-20">
        {[
          {
            title: "OTel Pipeline Builder",
            description: "Drag-and-drop collector config with real-time YAML generation",
            href: "/playground/otel-builder",
            icon: "⚙️",
          },
          {
            title: "Cardinality Simulator",
            description: "See how high-cardinality labels explode your series count and costs",
            href: "/playground/cardinality-simulator",
            icon: "📊",
          },
          {
            title: "Trace Waterfall",
            description: "Explore distributed traces and simulate 504 timeouts",
            href: "/playground/trace-waterfall",
            icon: "🌊",
          },
          {
            title: "SLO Calculator",
            description: "Calculate error budgets and multi-window burn rate thresholds",
            href: "/playground/slo-calculator",
            icon: "🎯",
          },
        ].map((feature) => (
          <Link
            key={feature.href}
            href={feature.href}
            className="rounded-xl border border-border bg-card p-5 hover:border-accent/40 hover:bg-card/80 transition-colors group"
          >
            <span className="text-2xl">{feature.icon}</span>
            <h3 className="mt-3 text-sm font-semibold text-foreground group-hover:text-accent transition-colors">
              {feature.title}
            </h3>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              {feature.description}
            </p>
          </Link>
        ))}
      </div>

      {/* AI Triage Section */}
      <div className="mt-20 max-w-2xl mx-auto text-center space-y-4">
        <h2 className="text-2xl font-bold text-foreground">AI Triage Engine</h2>
        <p className="text-muted">
          Paste your OTel config, PromQL queries, or trace data. Get a structured
          diagnosis with root cause analysis, topology visualization, and
          production-ready remediation steps.
        </p>
        <div className="flex items-center justify-center gap-3 text-xs text-muted font-mono">
          <span className="px-2 py-1 rounded bg-card border border-border">3 free credits</span>
          <span>•</span>
          <span className="px-2 py-1 rounded bg-card border border-border">Pro = unlimited</span>
        </div>
      </div>
    </main>
  );
}
