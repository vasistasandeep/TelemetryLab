import { describe, it, expect } from "vitest";
import { buildPrompt } from "./prompts";

describe("buildPrompt", () => {
  const validCategories = [
    "otel_pipeline",
    "cost_cardinality",
    "latency_trace",
    "slo_burn",
  ] as const;

  const samplePayload = `receivers:
  otlp:
    protocols:
      grpc:
exporters:
  datadog:
    api:
      key: abc123`;

  it.each(validCategories)(
    "returns system and user prompts for category: %s",
    (category) => {
      const result = buildPrompt(category, samplePayload);

      expect(result).toHaveProperty("system");
      expect(result).toHaveProperty("user");
      expect(result.system).toContain("observability");
      expect(result.user).toContain(samplePayload);
    }
  );

  it("includes DiagnosisSchema output format instructions in system prompt", () => {
    const { system } = buildPrompt("otel_pipeline", samplePayload);

    expect(system).toContain("public_preview");
    expect(system).toContain("pro_solution");
    expect(system).toContain("root_cause_summary");
    expect(system).toContain("impact_level");
    expect(system).toContain("topology_nodes");
    expect(system).toContain("full_remediation_steps");
    expect(system).toContain("production_ready_config");
    expect(system).toContain("config_language");
    expect(system).toContain("prevention_rule");
    expect(system).toContain("rollback_safeguard");
  });

  it("includes category-specific context for otel_pipeline", () => {
    const { system } = buildPrompt("otel_pipeline", samplePayload);

    expect(system).toContain("OpenTelemetry Collector pipeline");
    expect(system).toContain("Dropped spans");
    expect(system).toContain("batch processor");
  });

  it("includes category-specific context for cost_cardinality", () => {
    const { system } = buildPrompt("cost_cardinality", samplePayload);

    expect(system).toContain("cardinality explosion");
    expect(system).toContain("High-cardinality labels");
    expect(system).toContain("active time series");
  });

  it("includes category-specific context for latency_trace", () => {
    const { system } = buildPrompt("latency_trace", samplePayload);

    expect(system).toContain("p99 latency");
    expect(system).toContain("Critical path");
    expect(system).toContain("connection pool");
  });

  it("includes category-specific context for slo_burn", () => {
    const { system } = buildPrompt("slo_burn", samplePayload);

    expect(system).toContain("burn rate");
    expect(system).toContain("error budget");
    expect(system).toContain("multi-window");
  });

  it("wraps the payload in a code block in the user prompt", () => {
    const { user } = buildPrompt("otel_pipeline", samplePayload);

    expect(user).toContain("```");
    expect(user).toContain(samplePayload);
  });

  it("throws an error for an invalid category", () => {
    expect(() => buildPrompt("invalid_category", samplePayload)).toThrow(
      "Invalid diagnosis category: invalid_category"
    );
  });

  it("handles empty payload gracefully", () => {
    const result = buildPrompt("otel_pipeline", "");

    expect(result.system).toBeTruthy();
    expect(result.user).toContain("```");
  });
});
