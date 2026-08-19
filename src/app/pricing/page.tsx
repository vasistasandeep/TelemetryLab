"use client";

import { useState } from "react";

interface Feature {
  name: string;
  free: boolean;
  pro: boolean;
}

const features: Feature[] = [
  { name: "Interactive Playground Tools", free: true, pro: true },
  { name: "OTel Pipeline Visualizer", free: true, pro: true },
  { name: "Cardinality Simulator", free: true, pro: true },
  { name: "Trace Waterfall Explorer", free: true, pro: true },
  { name: "SLO / Burn Rate Calculator", free: true, pro: true },
  { name: "AI Diagnoses (3 free)", free: true, pro: true },
  { name: "Unlimited AI Diagnoses", free: false, pro: true },
  { name: "Full Remediation Runbooks", free: false, pro: true },
  { name: "Production-Ready Configs", free: false, pro: true },
  { name: "Priority Support", free: false, pro: true },
  { name: "Public Preview Only", free: true, pro: false },
];

function CheckIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      className="text-status-healthy shrink-0"
      aria-hidden="true"
    >
      <path
        d="M4 9.5l3.5 3.5L14 5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      className="text-status-critical/60 shrink-0"
      aria-hidden="true"
    >
      <path
        d="M5 5l8 8M13 5l-8 8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function PricingPage() {
  const [loading, setLoading] = useState(false);

  async function handleSubscribe() {
    setLoading(true);
    try {
      const res = await fetch("/api/stripe/checkout", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.url) {
        window.location.href = data.url;
      } else if (res.status === 401) {
        // Not authenticated — redirect to auth page
        window.location.href = "/auth?redirect=/pricing";
      } else {
        console.error("[pricing] Checkout failed:", data);
        setLoading(false);
      }
    } catch {
      console.error("[pricing] Network error creating checkout session");
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-center px-4 py-16 sm:py-24">
      {/* Header */}
      <div className="text-center max-w-2xl mb-12">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
          Simple, transparent pricing
        </h1>
        <p className="mt-4 text-lg text-muted">
          Start free with all playground tools. Upgrade to Pro for unlimited AI
          diagnostics and full remediation runbooks.
        </p>
      </div>

      {/* Pricing cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full max-w-4xl">
        {/* Free / Community Tier */}
        <div className="flex flex-col rounded-xl border border-border bg-card p-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-card-foreground">
              Free / Community
            </h2>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-4xl font-bold text-foreground">$0</span>
              <span className="text-muted text-sm">/month</span>
            </div>
            <p className="mt-3 text-sm text-muted">
              All playground tools plus 3 AI diagnoses to get started.
            </p>
          </div>

          <ul className="flex-1 space-y-3 mb-8" role="list">
            {features.map((feature) => (
              <li key={feature.name} className="flex items-center gap-3">
                {feature.free ? <CheckIcon /> : <CrossIcon />}
                <span
                  className={
                    feature.free ? "text-sm text-foreground" : "text-sm text-muted line-through"
                  }
                >
                  {feature.name}
                </span>
              </li>
            ))}
          </ul>

          <button
            disabled
            className="w-full rounded-lg border border-border bg-transparent py-3 text-sm font-medium text-muted cursor-default"
          >
            Current Plan
          </button>
        </div>

        {/* Pro Tier */}
        <div className="relative flex flex-col rounded-xl border-2 border-accent bg-card p-8 shadow-[0_0_24px_rgba(99,102,241,0.15)]">
          {/* Popular badge */}
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-accent px-4 py-1 text-xs font-semibold text-white">
            Most Popular
          </div>

          <div className="mb-6">
            <h2 className="text-xl font-semibold text-card-foreground">Pro</h2>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-4xl font-bold text-foreground">$29</span>
              <span className="text-muted text-sm">/month</span>
            </div>
            <p className="mt-3 text-sm text-muted">
              Unlimited AI diagnoses, full remediation runbooks, and
              production-ready configs.
            </p>
          </div>

          <ul className="flex-1 space-y-3 mb-8" role="list">
            {features.map((feature) => (
              <li key={feature.name} className="flex items-center gap-3">
                {feature.pro ? <CheckIcon /> : <CrossIcon />}
                <span
                  className={
                    feature.pro ? "text-sm text-foreground" : "text-sm text-muted line-through"
                  }
                >
                  {feature.name}
                </span>
              </li>
            ))}
          </ul>

          <button
            onClick={handleSubscribe}
            disabled={loading}
            className="w-full rounded-lg bg-accent py-3 text-sm font-medium text-white hover:bg-accent/90 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? "Redirecting..." : "Subscribe to Pro"}
          </button>
        </div>
      </div>
    </div>
  );
}
