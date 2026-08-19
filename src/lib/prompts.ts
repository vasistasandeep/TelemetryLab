/**
 * LLM Prompt Builder for TelemetryLab AI Triage Engine
 *
 * Builds category-specific structured prompts that guide the LLM to produce
 * output conforming to the DiagnosisSchema (public_preview + pro_solution).
 */

export type DiagnosisCategory =
  | "otel_pipeline"
  | "cost_cardinality"
  | "latency_trace"
  | "slo_burn";

const SYSTEM_PROMPT = `You are an expert observability engineer and SRE specializing in distributed systems, OpenTelemetry, cloud monitoring costs, latency analysis, and SLO/SLI management. You produce structured diagnostic output that is precise, actionable, and production-ready.

Your output MUST conform to the following JSON structure:

{
  "public_preview": {
    "root_cause_summary": "<string, minimum 10 characters, concise explanation of the root cause>",
    "impact_level": "<one of: low, medium, high, critical>",
    "estimated_waste_or_latency_impact": "<string describing the quantified impact, e.g. '$2,400/month wasted' or '450ms added p99 latency'>",
    "primary_fault_component": "<string identifying the component most responsible>",
    "step_one_immediate_fix": {
      "title": "<short title for the immediate fix>",
      "description": "<detailed description of the first remediation step>",
      "code_snippet": "<optional: a code/config snippet illustrating the fix>",
      "language": "<optional: language of the snippet, e.g. yaml, promql, json>"
    },
    "topology_nodes": [
      { "id": "<unique string id>", "label": "<display name>", "status": "<healthy | warning | critical>" }
    ]
  },
  "pro_solution": {
    "full_remediation_steps": ["<step 1>", "<step 2>", "...at least 2 steps"],
    "production_ready_config": "<complete production-ready configuration as a string>",
    "config_language": "<one of: yaml, promql, json, toml, hcl>",
    "prevention_rule": "<a rule or alert to prevent recurrence>",
    "rollback_safeguard": "<instructions for safe rollback if the fix causes issues>"
  }
}

Rules:
- topology_nodes MUST have at least 2 nodes representing the system components involved.
- full_remediation_steps MUST have at least 2 steps.
- All string fields must be non-empty.
- impact_level must reflect the actual severity of the issue.
- production_ready_config must be deployable as-is (not a placeholder).`;

const CATEGORY_PROMPTS: Record<DiagnosisCategory, string> = {
  otel_pipeline: `You are diagnosing an OpenTelemetry Collector pipeline issue. The user has provided their OTel Collector configuration or error logs.

Focus your analysis on:
- Dropped spans, metrics, or logs due to misconfiguration
- Pipeline bottlenecks (missing batch processor, memory limiter misconfiguration)
- Receiver/exporter connection failures
- Data loss from improper queue sizing or retry configuration
- Processor ordering issues that cause data corruption or loss

For topology_nodes, model the pipeline components (receivers, processors, exporters) and mark their health status based on the issue. Include at least the faulty component as "critical" and upstream/downstream components as "warning" or "healthy".

For production_ready_config, provide a corrected otel-collector-config.yaml.
Set config_language to "yaml".`,

  cost_cardinality: `You are diagnosing a cloud telemetry cost spike or metric cardinality explosion. The user has provided metric configurations, label definitions, or billing data.

Focus your analysis on:
- High-cardinality labels (user_id, request_id, order_id) causing series explosion
- Unbounded label values that grow with traffic
- Missing aggregation or relabeling rules
- Cost impact from excessive active time series
- RAM pressure on Prometheus/Mimir/Thanos from cardinality

For topology_nodes, model the metrics pipeline from source (application) through collection (Prometheus/OTel) to storage (remote write target). Mark components contributing to cost as "critical" or "warning".

For production_ready_config, provide relabeling rules, recording rules, or aggregation config to reduce cardinality.
Set config_language to "yaml" for Prometheus/OTel configs or "promql" for recording rules.`,

  latency_trace: `You are diagnosing a high p99 latency or distributed trace bottleneck. The user has provided trace data, span timings, or service performance metrics.

Focus your analysis on:
- Critical path identification in distributed traces
- Slow database queries or connection pool exhaustion
- Network hops adding unexpected latency
- Missing or misconfigured timeouts causing cascading delays
- Retry storms amplifying tail latency
- Resource contention (CPU, memory, I/O) causing span duration spikes

For topology_nodes, model the service dependency chain. Mark the bottleneck service as "critical", services experiencing degraded performance as "warning", and unaffected services as "healthy".

For production_ready_config, provide optimized service configuration (timeouts, connection pools, circuit breakers).
Set config_language to "yaml" for service configs, "json" for application configs, or "hcl" for infrastructure.`,

  slo_burn: `You are diagnosing SLO alert noise or error budget burn rate issues. The user has provided SLO definitions, alerting rules, or burn rate data.

Focus your analysis on:
- Misconfigured burn rate thresholds causing false positive alerts
- Too-sensitive short-window alerts firing on transient errors
- Error budget exhaustion patterns and contributing error sources
- Multi-window alert configuration issues
- SLI measurement inaccuracies (wrong denominator, missing error classification)

For topology_nodes, model the alerting pipeline from SLI measurement through burn rate calculation to alert firing. Mark misconfigured components as "critical" and noisy alert paths as "warning".

For production_ready_config, provide corrected alerting rules with proper multi-window burn rates.
Set config_language to "yaml" for alert manager configs or "promql" for recording/alerting rules.`,
};

/**
 * Builds a structured prompt for the LLM based on the diagnosis category and user payload.
 *
 * @param category - One of the four diagnosis categories
 * @param payload - The user-submitted configuration, logs, or query payload
 * @returns The combined system and user prompt string for the LLM
 */
export function buildPrompt(
  category: string,
  payload: string
): { system: string; user: string } {
  const categoryKey = category as DiagnosisCategory;
  const categoryContext = CATEGORY_PROMPTS[categoryKey];

  if (!categoryContext) {
    throw new Error(`Invalid diagnosis category: ${category}`);
  }

  const system = `${SYSTEM_PROMPT}\n\n${categoryContext}`;

  const user = `Analyze the following input and produce a structured diagnosis:\n\n\`\`\`\n${payload}\n\`\`\``;

  return { system, user };
}
