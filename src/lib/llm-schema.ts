import { z } from "zod";

export const TopologyNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: z.enum(["healthy", "warning", "critical"]),
});

export const PublicPreviewSchema = z.object({
  root_cause_summary: z.string().min(10),
  impact_level: z.enum(["low", "medium", "high", "critical"]),
  estimated_waste_or_latency_impact: z.string(),
  primary_fault_component: z.string(),
  step_one_immediate_fix: z.object({
    title: z.string(),
    description: z.string(),
    code_snippet: z.string().optional(),
    language: z.string().optional(),
  }),
  topology_nodes: z.array(TopologyNodeSchema).min(2),
});

export const ProSolutionSchema = z.object({
  full_remediation_steps: z.array(z.string()).min(2),
  production_ready_config: z.string(),
  config_language: z.enum(["yaml", "promql", "json", "toml", "hcl"]),
  prevention_rule: z.string(),
  rollback_safeguard: z.string(),
});

export const DiagnosisSchema = z.object({
  public_preview: PublicPreviewSchema,
  pro_solution: ProSolutionSchema,
});

export type Diagnosis = z.infer<typeof DiagnosisSchema>;
export type PublicPreview = z.infer<typeof PublicPreviewSchema>;
export type ProSolution = z.infer<typeof ProSolutionSchema>;
export type TopologyNode = z.infer<typeof TopologyNodeSchema>;
