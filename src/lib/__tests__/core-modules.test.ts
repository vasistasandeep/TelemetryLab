import { describe, it, expect } from "vitest";
import * as yaml from "js-yaml";
import {
  calculateCardinality,
  type CardinalityInputs,
} from "../cardinality";
import { calculateSLO, type SLOInputs } from "../slo";
import {
  generateOtelYaml,
  validatePipeline,
  type PipelineNode,
} from "../otel-config";
import type { Edge } from "@xyflow/react";

// ─── calculateCardinality ────────────────────────────────────────────────────

describe("calculateCardinality", () => {
  it("returns baseline series (1 per microservice) when no labels are active", () => {
    const inputs: CardinalityInputs = {
      microservices: 10,
      baseRPS: 1000,
      labels: {
        user_id: false,
        order_id: false,
        region: false,
        status_code: false,
      },
    };

    const result = calculateCardinality(inputs);
    expect(result.totalActiveSeries).toBe(10);
    // RAM and cost are very small for 10 series but still computed
    expect(result.ramUsageMB).toBeGreaterThanOrEqual(0);
    // Cost rounds to 0.00 for 10 series due to exponential formula at low scale
    expect(result.estimatedMonthlyCostUSD).toBeGreaterThanOrEqual(0);
  });

  it("computes series = microservices × single label cardinality", () => {
    const inputs: CardinalityInputs = {
      microservices: 5,
      baseRPS: 500,
      labels: {
        user_id: false,
        order_id: false,
        region: true, // cardinality: 20
        status_code: false,
      },
    };

    const result = calculateCardinality(inputs);
    expect(result.totalActiveSeries).toBe(5 * 20);
  });

  it("computes series = microservices × product of multiple label cardinalities", () => {
    const inputs: CardinalityInputs = {
      microservices: 3,
      baseRPS: 100,
      labels: {
        user_id: false,
        order_id: false,
        region: true, // 20
        status_code: true, // 5
      },
    };

    const result = calculateCardinality(inputs);
    expect(result.totalActiveSeries).toBe(3 * 20 * 5);
  });

  it("computes series with all labels active", () => {
    const inputs: CardinalityInputs = {
      microservices: 2,
      baseRPS: 1000,
      labels: {
        user_id: true, // 100,000
        order_id: true, // 1,000,000
        region: true, // 20
        status_code: true, // 5
      },
    };

    const result = calculateCardinality(inputs);
    expect(result.totalActiveSeries).toBe(
      2 * 100_000 * 1_000_000 * 20 * 5
    );
  });

  it("returns zero for all fields when microservices is 0", () => {
    const inputs: CardinalityInputs = {
      microservices: 0,
      baseRPS: 1000,
      labels: {
        user_id: true,
        order_id: false,
        region: false,
        status_code: false,
      },
    };

    const result = calculateCardinality(inputs);
    expect(result.totalActiveSeries).toBe(0);
    expect(result.ramUsageMB).toBe(0);
    expect(result.estimatedMonthlyCostUSD).toBe(0);
    expect(result.chartData).toHaveLength(1);
    expect(result.chartData[0]).toEqual({ series: 0, ram: 0, cost: 0 });
  });

  it("generates chart data with 11 points (0 to totalActiveSeries)", () => {
    const inputs: CardinalityInputs = {
      microservices: 10,
      baseRPS: 100,
      labels: {
        user_id: false,
        order_id: false,
        region: true,
        status_code: false,
      },
    };

    const result = calculateCardinality(inputs);
    // 10 intervals = 11 points (including 0)
    expect(result.chartData).toHaveLength(11);
    expect(result.chartData[0]!.series).toBe(0);
    expect(result.chartData[result.chartData.length - 1]!.series).toBe(
      result.totalActiveSeries
    );
  });

  it("produces higher RAM and cost for higher series counts", () => {
    const low: CardinalityInputs = {
      microservices: 1,
      baseRPS: 100,
      labels: {
        user_id: false,
        order_id: false,
        region: true,
        status_code: false,
      },
    };
    const high: CardinalityInputs = {
      microservices: 10,
      baseRPS: 100,
      labels: {
        user_id: true,
        order_id: false,
        region: true,
        status_code: false,
      },
    };

    const lowResult = calculateCardinality(low);
    const highResult = calculateCardinality(high);

    expect(highResult.totalActiveSeries).toBeGreaterThan(lowResult.totalActiveSeries);
    expect(highResult.ramUsageMB).toBeGreaterThan(lowResult.ramUsageMB);
    expect(highResult.estimatedMonthlyCostUSD).toBeGreaterThan(
      lowResult.estimatedMonthlyCostUSD
    );
  });
});

// ─── calculateSLO ────────────────────────────────────────────────────────────

describe("calculateSLO", () => {
  it("calculates error budget for 99.0% SLO", () => {
    const inputs: SLOInputs = { sloTarget: 99.0, rollingWindowDays: 30 };
    const result = calculateSLO(inputs);

    expect(result.errorBudgetPercent).toBeCloseTo(1.0);
    // 30 days * 24 * 60 = 43,200 minutes; 1% of that = 432
    expect(result.allowableDowntimeMinutes).toBeCloseTo(432);
  });

  it("calculates error budget for 99.99% SLO", () => {
    const inputs: SLOInputs = { sloTarget: 99.99, rollingWindowDays: 30 };
    const result = calculateSLO(inputs);

    expect(result.errorBudgetPercent).toBeCloseTo(0.01);
    // 30 * 24 * 60 * 0.0001 = 4.32 minutes
    expect(result.allowableDowntimeMinutes).toBeCloseTo(4.32);
  });

  it("calculates correctly for 7-day rolling window", () => {
    const inputs: SLOInputs = { sloTarget: 99.9, rollingWindowDays: 7 };
    const result = calculateSLO(inputs);

    const totalMinutes = 7 * 24 * 60; // 10,080
    const expected = totalMinutes * (0.1 / 100); // 10.08
    expect(result.allowableDowntimeMinutes).toBeCloseTo(expected);
  });

  it("calculates correctly for 90-day rolling window", () => {
    const inputs: SLOInputs = { sloTarget: 99.9, rollingWindowDays: 90 };
    const result = calculateSLO(inputs);

    const totalMinutes = 90 * 24 * 60; // 129,600
    const expected = totalMinutes * (0.1 / 100); // 129.6
    expect(result.allowableDowntimeMinutes).toBeCloseTo(expected);
  });

  it("returns standard burn rate thresholds", () => {
    const inputs: SLOInputs = { sloTarget: 99.5, rollingWindowDays: 30 };
    const result = calculateSLO(inputs);

    expect(result.burnRateThresholds.shortWindow.hours).toBe(1);
    expect(result.burnRateThresholds.shortWindow.burnRate).toBe(14.4);
    expect(result.burnRateThresholds.longWindow.hours).toBe(6);
    expect(result.burnRateThresholds.longWindow.burnRate).toBe(2.0);
  });

  it("generates chart data for the full rolling window", () => {
    const inputs: SLOInputs = { sloTarget: 99.9, rollingWindowDays: 7 };
    const result = calculateSLO(inputs);

    const totalHours = 7 * 24; // 168
    // Chart includes hour 0 through hour totalHours
    expect(result.chartData).toHaveLength(totalHours + 1);
    expect(result.chartData[0]!.hour).toBe(0);
    expect(result.chartData[0]!.budgetRemaining).toBe(100);
    expect(result.chartData[result.chartData.length - 1]!.hour).toBe(totalHours);
    expect(result.chartData[result.chartData.length - 1]!.budgetRemaining).toBe(0);
  });

  it("validates the downtime formula: rollingWindowDays * 24 * 60 * ((100 - sloTarget) / 100)", () => {
    const testCases: Array<{ target: number; window: 7 | 30 | 90 }> = [
      { target: 99.0, window: 7 },
      { target: 99.5, window: 30 },
      { target: 99.9, window: 90 },
      { target: 99.95, window: 7 },
      { target: 99.99, window: 90 },
    ];

    for (const { target, window } of testCases) {
      const result = calculateSLO({ sloTarget: target, rollingWindowDays: window });
      const expected = window * 24 * 60 * ((100 - target) / 100);
      expect(result.allowableDowntimeMinutes).toBeCloseTo(expected, 5);
    }
  });
});

// ─── generateOtelYaml ────────────────────────────────────────────────────────

describe("generateOtelYaml", () => {
  it("produces valid YAML output", () => {
    const nodes: PipelineNode[] = [
      { id: "r1", type: "receiver", name: "otlp" },
      { id: "p1", type: "processor", name: "batch" },
      { id: "e1", type: "exporter", name: "datadog" },
    ];
    const edges: Edge[] = [
      { id: "e1-2", source: "r1", target: "p1" },
      { id: "e2-3", source: "p1", target: "e1" },
    ];

    const output = generateOtelYaml(nodes, edges);

    // Should parse as valid YAML without throwing
    const parsed = yaml.load(output) as Record<string, unknown>;
    expect(parsed).toBeDefined();
    expect(typeof parsed).toBe("object");
  });

  it("contains all referenced node names in correct sections", () => {
    const nodes: PipelineNode[] = [
      { id: "r1", type: "receiver", name: "otlp" },
      { id: "r2", type: "receiver", name: "prometheus" },
      { id: "p1", type: "processor", name: "batch" },
      { id: "p2", type: "processor", name: "memory_limiter" },
      { id: "e1", type: "exporter", name: "datadog" },
      { id: "e2", type: "exporter", name: "clickhouse" },
    ];
    const edges: Edge[] = [
      { id: "e1", source: "r1", target: "p1" },
      { id: "e2", source: "p1", target: "p2" },
      { id: "e3", source: "p2", target: "e1" },
      { id: "e4", source: "r2", target: "p1" },
      { id: "e5", source: "p2", target: "e2" },
    ];

    const output = generateOtelYaml(nodes, edges);
    const parsed = yaml.load(output) as Record<string, unknown>;

    // Verify top-level sections
    expect(parsed).toHaveProperty("receivers");
    expect(parsed).toHaveProperty("processors");
    expect(parsed).toHaveProperty("exporters");
    expect(parsed).toHaveProperty("service");

    const receivers = parsed.receivers as Record<string, unknown>;
    const processors = parsed.processors as Record<string, unknown>;
    const exporters = parsed.exporters as Record<string, unknown>;

    expect(receivers).toHaveProperty("otlp");
    expect(receivers).toHaveProperty("prometheus");
    expect(processors).toHaveProperty("batch");
    expect(processors).toHaveProperty("memory_limiter");
    expect(exporters).toHaveProperty("datadog");
    expect(exporters).toHaveProperty("clickhouse");
  });

  it("generates service.pipelines section with receiver and exporter refs", () => {
    const nodes: PipelineNode[] = [
      { id: "r1", type: "receiver", name: "otlp" },
      { id: "p1", type: "processor", name: "batch" },
      { id: "e1", type: "exporter", name: "datadog" },
    ];
    const edges: Edge[] = [
      { id: "e1-2", source: "r1", target: "p1" },
      { id: "e2-3", source: "p1", target: "e1" },
    ];

    const output = generateOtelYaml(nodes, edges);
    const parsed = yaml.load(output) as Record<string, unknown>;
    const service = parsed.service as Record<string, unknown>;

    expect(service).toHaveProperty("pipelines");
    const pipelines = service.pipelines as Record<string, unknown>;
    const tracesPipeline = pipelines.traces as {
      receivers: string[];
      processors: string[];
      exporters: string[];
    };

    expect(tracesPipeline.receivers).toContain("otlp");
    expect(tracesPipeline.processors).toContain("batch");
    expect(tracesPipeline.exporters).toContain("datadog");
  });

  it("handles empty node/edge arrays without throwing", () => {
    const output = generateOtelYaml([], []);
    const parsed = yaml.load(output) as Record<string, unknown>;
    expect(parsed).toBeDefined();
  });
});

// ─── validatePipeline ────────────────────────────────────────────────────────

describe("validatePipeline", () => {
  it("returns valid when receiver connects through batch processor to exporter", () => {
    const nodes: PipelineNode[] = [
      { id: "r1", type: "receiver", name: "otlp" },
      { id: "p1", type: "processor", name: "batch" },
      { id: "e1", type: "exporter", name: "datadog" },
    ];
    const edges: Edge[] = [
      { id: "e1", source: "r1", target: "p1" },
      { id: "e2", source: "p1", target: "e1" },
    ];

    const result = validatePipeline(nodes, edges);
    expect(result.isValid).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });

  it("returns valid when receiver connects through memory_limiter to exporter", () => {
    const nodes: PipelineNode[] = [
      { id: "r1", type: "receiver", name: "otlp" },
      { id: "p1", type: "processor", name: "memory_limiter" },
      { id: "e1", type: "exporter", name: "datadog" },
    ];
    const edges: Edge[] = [
      { id: "e1", source: "r1", target: "p1" },
      { id: "e2", source: "p1", target: "e1" },
    ];

    const result = validatePipeline(nodes, edges);
    expect(result.isValid).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });

  it("warns when receiver connects directly to exporter without required processor", () => {
    const nodes: PipelineNode[] = [
      { id: "r1", type: "receiver", name: "otlp" },
      { id: "e1", type: "exporter", name: "datadog" },
    ];
    const edges: Edge[] = [{ id: "e1", source: "r1", target: "e1" }];

    const result = validatePipeline(nodes, edges);
    expect(result.isValid).toBe(false);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]!.nodeIds).toContain("r1");
    expect(result.warnings[0]!.nodeIds).toContain("e1");
    expect(result.warnings[0]!.message).toContain("Batch/Memory Limiter");
  });

  it("warns when only a non-required processor is between receiver and exporter", () => {
    const nodes: PipelineNode[] = [
      { id: "r1", type: "receiver", name: "otlp" },
      { id: "p1", type: "processor", name: "attributes" }, // not batch or memory_limiter
      { id: "e1", type: "exporter", name: "datadog" },
    ];
    const edges: Edge[] = [
      { id: "e1", source: "r1", target: "p1" },
      { id: "e2", source: "p1", target: "e1" },
    ];

    const result = validatePipeline(nodes, edges);
    expect(result.isValid).toBe(false);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]!.nodeIds).toContain("r1");
    expect(result.warnings[0]!.nodeIds).toContain("e1");
  });

  it("generates separate warnings for multiple receiver-exporter pairs missing processors", () => {
    const nodes: PipelineNode[] = [
      { id: "r1", type: "receiver", name: "otlp" },
      { id: "r2", type: "receiver", name: "jaeger" },
      { id: "e1", type: "exporter", name: "datadog" },
      { id: "e2", type: "exporter", name: "clickhouse" },
    ];
    const edges: Edge[] = [
      { id: "e1", source: "r1", target: "e1" },
      { id: "e2", source: "r1", target: "e2" },
      { id: "e3", source: "r2", target: "e1" },
    ];

    const result = validatePipeline(nodes, edges);
    expect(result.isValid).toBe(false);
    // r1→e1, r1→e2, r2→e1 = 3 warnings
    expect(result.warnings).toHaveLength(3);
  });

  it("returns valid for an empty pipeline", () => {
    const result = validatePipeline([], []);
    expect(result.isValid).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });

  it("handles receiver with no outgoing edges without warnings", () => {
    const nodes: PipelineNode[] = [
      { id: "r1", type: "receiver", name: "otlp" },
    ];
    const edges: Edge[] = [];

    const result = validatePipeline(nodes, edges);
    expect(result.isValid).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });
});
