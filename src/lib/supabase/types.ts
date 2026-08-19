import type { PublicPreview, ProSolution } from "@/lib/llm-schema";

export type DiagnosisCategory =
  | "otel_pipeline"
  | "cost_cardinality"
  | "latency_trace"
  | "slo_burn";

export interface Profile {
  id: string;
  email: string;
  is_pro: boolean;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  credits_remaining: number;
  created_at: string;
}

export interface DiagnosisRow {
  id: string;
  user_id: string;
  category: DiagnosisCategory;
  input_payload: string;
  public_preview: PublicPreview;
  pro_solution: ProSolution;
  created_at: string;
}
