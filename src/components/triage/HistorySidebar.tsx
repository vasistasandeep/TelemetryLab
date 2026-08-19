"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { DiagnosisCategory } from "@/lib/supabase/types";

interface HistoryItem {
  id: string;
  category: DiagnosisCategory;
  public_preview: { impact_level?: string } | null;
  created_at: string;
}

const CATEGORY_LABELS: Record<DiagnosisCategory, string> = {
  otel_pipeline: "OTel Pipeline",
  cost_cardinality: "Cost & Cardinality",
  latency_trace: "Latency Trace",
  slo_burn: "SLO Burn",
};

type ImpactLevel = "low" | "medium" | "high" | "critical";

const IMPACT_STYLES: Record<ImpactLevel, string> = {
  low: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  medium: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  high: "bg-rose-500/20 text-rose-400 border-rose-500/30",
  critical: "bg-red-500/20 text-red-400 border-red-500/30 animate-pulse",
};

function getRelativeTime(dateString: string): string {
  const now = new Date();
  const date = new Date(dateString);
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHr / 24);

  if (diffSec < 60) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function HistorySidebar() {
  const [diagnoses, setDiagnoses] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchHistory() {
      const supabase = createClient();

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from("diagnoses")
        .select("id, category, public_preview, created_at")
        .order("created_at", { ascending: false })
        .limit(20);

      if (!error && data) {
        setDiagnoses(data as HistoryItem[]);
      }

      setLoading(false);
    }

    fetchHistory();
  }, []);

  return (
    <aside className="hidden lg:flex w-72 flex-col border-r border-border bg-surface overflow-y-auto">
      <div className="p-4 border-b border-border">
        <h2 className="text-sm font-semibold text-foreground font-mono">
          History
        </h2>
        <p className="text-xs text-muted mt-1">Past diagnoses</p>
      </div>

      <div className="flex-1 p-2">
        {loading ? (
          <div className="space-y-3 p-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-16 rounded-md bg-border/30 animate-pulse"
              />
            ))}
          </div>
        ) : diagnoses.length === 0 ? (
          <div className="p-4 text-center">
            <p className="text-xs text-muted italic">No diagnoses yet</p>
          </div>
        ) : (
          <ul className="space-y-1">
            {diagnoses.map((item) => {
              const impactLevel = (item.public_preview?.impact_level ??
                "low") as ImpactLevel;
              const badgeStyle =
                IMPACT_STYLES[impactLevel] ?? IMPACT_STYLES.low;

              return (
                <li key={item.id}>
                  <Link
                    href={`/diagnose/${item.id}`}
                    className="block rounded-md px-3 py-2.5 hover:bg-border/20 transition-colors group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-foreground truncate font-mono">
                        {CATEGORY_LABELS[item.category]}
                      </span>
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${badgeStyle}`}
                      >
                        {impactLevel}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted mt-1 font-mono">
                      {getRelativeTime(item.created_at)}
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
