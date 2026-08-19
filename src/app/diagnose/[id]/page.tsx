import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { PublicPreview, ProSolution } from "@/lib/llm-schema";
import { TopologyGraph } from "@/components/triage/TopologyGraph";
import { RemediationPanel } from "@/components/triage/RemediationPanel";

export default async function DiagnosisPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: diagnosis, error } = await supabase
    .from("diagnoses")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !diagnosis) {
    notFound();
  }

  const publicPreview = diagnosis.public_preview as unknown as PublicPreview;
  const proSolution = diagnosis.pro_solution as unknown as ProSolution | null;

  const topologyNodes = publicPreview.topology_nodes ?? [];

  return (
    <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Page Title */}
        <div>
          <h1 className="text-xl font-bold text-foreground font-mono">
            Diagnosis Results
          </h1>
          <p className="text-sm text-muted mt-1">
            {publicPreview.primary_fault_component}
          </p>
        </div>

        {/* Split View Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left Panel — Topology Graph */}
          <section
            className="rounded-xl border border-border bg-card p-5"
            aria-label="System Topology"
          >
            <h2 className="text-sm font-semibold text-card-foreground font-mono mb-4">
              Topology Graph
            </h2>
            <TopologyGraph nodes={topologyNodes} />
            {/* Legend */}
            <div className="flex items-center gap-4 mt-4 pt-4 border-t border-border">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-status-healthy" />
                <span className="text-[11px] text-muted">Healthy</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-status-warning" />
                <span className="text-[11px] text-muted">Warning</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-status-critical" />
                <span className="text-[11px] text-muted">Critical</span>
              </div>
            </div>
          </section>

          {/* Right Panel — Remediation Content */}
          <RemediationPanel
            publicPreview={publicPreview}
            proSolution={proSolution}
          />
        </div>
      </div>
    </main>
  );
}
