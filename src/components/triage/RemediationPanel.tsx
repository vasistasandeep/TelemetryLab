"use client";

import { toast } from "sonner";
import type { PublicPreview, ProSolution } from "@/lib/llm-schema";

const IMPACT_STYLES: Record<string, string> = {
  low: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  medium: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  high: "bg-rose-500/20 text-rose-400 border-rose-500/30",
  critical: "bg-red-500/20 text-red-400 border-red-500/30 animate-pulse",
};

interface RemediationPanelProps {
  publicPreview: PublicPreview;
  proSolution: ProSolution | null;
}

export function RemediationPanel({
  publicPreview,
  proSolution,
}: RemediationPanelProps) {
  const impactLevel = publicPreview.impact_level ?? "low";
  const impactStyle = IMPACT_STYLES[impactLevel] ?? IMPACT_STYLES.low;

  async function handleCopyConfig(config: string) {
    try {
      await navigator.clipboard.writeText(config);
      toast.success("Config copied to clipboard");
    } catch {
      toast.error("Failed to copy config");
    }
  }

  return (
    <section className="space-y-4" aria-label="Remediation Steps">
      {/* Summary Banner */}
      <div className="rounded-xl border border-border bg-card p-4 flex items-center gap-3">
        <span
          className={`inline-flex items-center px-2 py-1 rounded text-xs font-semibold border ${impactStyle}`}
        >
          {impactLevel}
        </span>
        <p className="text-sm text-muted">
          {publicPreview.estimated_waste_or_latency_impact}
        </p>
      </div>

      {/* Root Cause Summary */}
      <div className="rounded-xl border border-border bg-card p-4">
        <h3 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">
          Root Cause
        </h3>
        <p className="text-sm text-card-foreground leading-relaxed">
          {publicPreview.root_cause_summary}
        </p>
      </div>

      {/* Step 1 — Immediate Fix (always visible) */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-2 mb-3">
          <span className="flex items-center justify-center w-5 h-5 rounded-full bg-accent/20 text-accent text-xs font-bold">
            1
          </span>
          <h3 className="text-sm font-semibold text-card-foreground">
            {publicPreview.step_one_immediate_fix.title}
          </h3>
        </div>
        <p className="text-sm text-muted leading-relaxed mb-3">
          {publicPreview.step_one_immediate_fix.description}
        </p>
        {publicPreview.step_one_immediate_fix.code_snippet && (
          <pre className="rounded-lg bg-background border border-border p-3 text-xs text-card-foreground font-mono overflow-x-auto">
            <code>{publicPreview.step_one_immediate_fix.code_snippet}</code>
          </pre>
        )}
      </div>

      {/* Steps 2-5 — Blurred/Locked for non-Pro, visible for Pro */}
      {proSolution ? (
        /* Pro user: show full remediation steps */
        <>
          {proSolution.full_remediation_steps.map(
            (step: string, idx: number) => (
              <div
                key={idx}
                className="rounded-xl border border-border bg-card p-4"
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-accent/20 text-accent text-xs font-bold">
                    {idx + 2}
                  </span>
                  <h3 className="text-sm font-semibold text-card-foreground">
                    Step {idx + 2}
                  </h3>
                </div>
                <p className="text-sm text-muted leading-relaxed">{step}</p>
              </div>
            )
          )}

          {/* Production-Ready Config with copy button */}
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-muted uppercase tracking-wide">
                Production-Ready Config
              </h3>
              <button
                onClick={() =>
                  handleCopyConfig(proSolution.production_ready_config)
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border bg-background text-xs font-medium text-muted hover:text-card-foreground hover:border-accent/50 transition-colors"
                aria-label="Copy production config to clipboard"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-3.5 w-3.5"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path d="M8 3a1 1 0 011-1h2a1 1 0 110 2H9a1 1 0 01-1-1z" />
                  <path d="M6 3a2 2 0 00-2 2v11a2 2 0 002 2h8a2 2 0 002-2V5a2 2 0 00-2-2 3 3 0 01-3 3H9a3 3 0 01-3-3z" />
                </svg>
                Copy
              </button>
            </div>
            <pre className="rounded-lg bg-background border border-border p-3 text-xs text-card-foreground font-mono overflow-x-auto">
              <code data-language={proSolution.config_language}>
                {proSolution.production_ready_config}
              </code>
            </pre>
            <span className="inline-block mt-2 text-[10px] text-muted font-mono uppercase">
              {proSolution.config_language}
            </span>
          </div>

          {/* Prevention Rule */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">
              Prevention Rule
            </h3>
            <p className="text-sm text-card-foreground leading-relaxed">
              {proSolution.prevention_rule}
            </p>
          </div>

          {/* Rollback Safeguard */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="text-xs font-semibold text-muted uppercase tracking-wide mb-2">
              Rollback Safeguard
            </h3>
            <p className="text-sm text-card-foreground leading-relaxed">
              {proSolution.rollback_safeguard}
            </p>
          </div>
        </>
      ) : (
        /* Non-Pro user: blurred placeholder cards */
        <>
          {[2, 3, 4, 5].map((stepNum) => (
            <div
              key={stepNum}
              className="relative rounded-xl border border-border bg-card p-4 select-none"
            >
              <div className="blur-sm pointer-events-none">
                <div className="flex items-center gap-2 mb-2">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-accent/20 text-accent text-xs font-bold">
                    {stepNum}
                  </span>
                  <h3 className="text-sm font-semibold text-card-foreground">
                    Step {stepNum}
                  </h3>
                </div>
                <p className="text-sm text-muted">
                  Detailed remediation step with production-ready configuration
                  and rollback safeguards...
                </p>
              </div>
              {/* Lock overlay */}
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-card/60 backdrop-blur-[1px]">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border bg-card text-xs font-medium text-muted">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-3.5 w-3.5"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path
                      fillRule="evenodd"
                      d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z"
                      clipRule="evenodd"
                    />
                  </svg>
                  Pro
                </span>
              </div>
            </div>
          ))}

          {/* Paywall CTA */}
          <div className="rounded-xl border border-accent/30 bg-accent/5 p-5 text-center">
            <h3 className="text-sm font-semibold text-card-foreground mb-1">
              Unlock Full Remediation Runbook
            </h3>
            <p className="text-xs text-muted mb-4">
              Get all steps, production-ready configs, prevention rules, and
              rollback safeguards with Pro.
            </p>
            <a
              href="/pricing"
              className="inline-flex items-center px-4 py-2 rounded-lg bg-accent text-sm font-semibold text-white hover:bg-accent/90 transition-colors"
            >
              Upgrade to Pro
            </a>
          </div>
        </>
      )}
    </section>
  );
}
