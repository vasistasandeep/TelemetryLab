/**
 * Property-Based Tests for OTel Config Generator
 *
 * Property 1: Pipeline Validation Detects Missing Processors
 * For any set of pipeline nodes and edges where a Receiver is directly connected
 * to an Exporter without an intermediate Batch or Memory_Limiter Processor,
 * validatePipeline SHALL return a warning identifying those nodes.
 *
 * **Validates: Requirements 2.3**
 *
 * Property 2: OTel YAML Generation Produces Valid Configuration
 * For any valid set of pipeline nodes and edges connecting them,
 * generateOtelYaml SHALL produce output that parses as valid YAML
 * and contains all referenced node names in their correct top-level sections.
 *
 * **Validates: Requirements 2.4**
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import * as yaml from "js-yaml";
import { generateOtelYaml, validatePipeline, PipelineNode } from "../otel-config";
import type { Edge } from "@xyflow/react";

// Known component names from the design
const RECEIVER_NAMES = ["otlp", "prometheus", "jaeger"] as const;
const PROCESSOR_NAMES = ["batch", "memory_limiter", "attributes"] as const;
const EXPORTER_NAMES = ["datadog", "prometheus", "clickhouse", "cloudwatch"] as const;

/**
 * Arbitrary for generating a non-empty set of pipeline nodes
 * with unique IDs and valid types/names.
 */
function pipelineNodesArb(): fc.Arbitrary<PipelineNode[]> {
  const receiverArb = fc.record({
    id: fc.constant(""),
    type: fc.constant("receiver" as const),
    name: fc.constantFrom(...RECEIVER_NAMES),
  });

  const processorArb = fc.record({
    id: fc.constant(""),
    type: fc.constant("processor" as const),
    name: fc.constantFrom(...PROCESSOR_NAMES),
  });

  const exporterArb = fc.record({
    id: fc.constant(""),
    type: fc.constant("exporter" as const),
    name: fc.constantFrom(...EXPORTER_NAMES),
  });

  return fc
    .record({
      receivers: fc.array(receiverArb, { minLength: 1, maxLength: 3 }),
      processors: fc.array(processorArb, { minLength: 0, maxLength: 3 }),
      exporters: fc.array(exporterArb, { minLength: 1, maxLength: 4 }),
    })
    .map(({ receivers, processors, exporters }) => {
      // Deduplicate by name within each type and assign unique IDs
      const dedupedReceivers = deduplicateByName(receivers);
      const dedupedProcessors = deduplicateByName(processors);
      const dedupedExporters = deduplicateByName(exporters);

      let counter = 0;
      const nodes: PipelineNode[] = [];

      for (const r of dedupedReceivers) {
        nodes.push({ ...r, id: `receiver-${counter++}` });
      }
      for (const p of dedupedProcessors) {
        nodes.push({ ...p, id: `processor-${counter++}` });
      }
      for (const e of dedupedExporters) {
        nodes.push({ ...e, id: `exporter-${counter++}` });
      }

      return nodes;
    });
}

function deduplicateByName<T extends { name: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.name)) return false;
    seen.add(item.name);
    return true;
  });
}

/**
 * Arbitrary for generating valid edges between nodes.
 * Edges flow from receivers → processors → exporters (or receivers → exporters).
 */
function edgesArb(nodes: PipelineNode[]): fc.Arbitrary<Edge[]> {
  const receivers = nodes.filter((n) => n.type === "receiver");
  const processors = nodes.filter((n) => n.type === "processor");
  const exporters = nodes.filter((n) => n.type === "exporter");

  // Build possible edges: receiver→processor, processor→processor,
  // processor→exporter, receiver→exporter
  const possibleEdges: Edge[] = [];
  let edgeId = 0;

  for (const r of receivers) {
    for (const p of processors) {
      possibleEdges.push({ id: `e-${edgeId++}`, source: r.id, target: p.id });
    }
    for (const e of exporters) {
      possibleEdges.push({ id: `e-${edgeId++}`, source: r.id, target: e.id });
    }
  }

  for (const p of processors) {
    for (const e of exporters) {
      possibleEdges.push({ id: `e-${edgeId++}`, source: p.id, target: e.id });
    }
    for (const p2 of processors) {
      if (p.id !== p2.id) {
        possibleEdges.push({ id: `e-${edgeId++}`, source: p.id, target: p2.id });
      }
    }
  }

  if (possibleEdges.length === 0) {
    return fc.constant([]);
  }

  // Select a random subset of possible edges (at least 1 to make it meaningful)
  return fc.subarray(possibleEdges, { minLength: 1, maxLength: possibleEdges.length });
}

/**
 * Combined arbitrary: generate nodes, then edges based on those nodes.
 */
function pipelineGraphArb(): fc.Arbitrary<{ nodes: PipelineNode[]; edges: Edge[] }> {
  return pipelineNodesArb().chain((nodes) =>
    edgesArb(nodes).map((edges) => ({ nodes, edges }))
  );
}

/**
 * Property 1: Pipeline Validation Detects Missing Processors
 *
 * **Validates: Requirements 2.3**
 *
 * Strategy: Generate pipeline configurations where at least one Receiver
 * connects directly to at least one Exporter, with NO intermediate Batch
 * or Memory_Limiter processor on any path between them. Assert that
 * validatePipeline returns warnings identifying those specific node pairs.
 */
describe("Property 1: Pipeline Validation Detects Missing Processors", () => {
  // Non-safety processors that do NOT satisfy the batch/memory_limiter requirement
  const NON_SAFETY_PROCESSORS = ["attributes"] as const;

  /**
   * Generate a pipeline graph where a receiver connects directly to an exporter
   * without batch or memory_limiter in between. May optionally include non-safety
   * processors (like "attributes") that should NOT suppress the warning.
   */
  function missingProcessorGraphArb(): fc.Arbitrary<{
    nodes: PipelineNode[];
    edges: Edge[];
    receiverId: string;
    exporterId: string;
  }> {
    return fc
      .record({
        receiverName: fc.constantFrom(...RECEIVER_NAMES),
        exporterName: fc.constantFrom(...EXPORTER_NAMES),
        // Optionally include non-safety processors between receiver and exporter
        includeNonSafetyProcessor: fc.boolean(),
        nonSafetyProcessorName: fc.constantFrom(...NON_SAFETY_PROCESSORS),
        // Optionally include additional unconnected nodes to increase graph complexity
        extraReceivers: fc.array(fc.constantFrom(...RECEIVER_NAMES), {
          minLength: 0,
          maxLength: 2,
        }),
        extraExporters: fc.array(fc.constantFrom(...EXPORTER_NAMES), {
          minLength: 0,
          maxLength: 2,
        }),
      })
      .map(
        ({
          receiverName,
          exporterName,
          includeNonSafetyProcessor,
          nonSafetyProcessorName,
          extraReceivers,
          extraExporters,
        }) => {
          let nodeId = 0;
          const nodes: PipelineNode[] = [];
          const edges: Edge[] = [];
          let edgeId = 0;

          // Primary receiver
          const receiverId = `receiver-${nodeId++}`;
          nodes.push({ id: receiverId, type: "receiver", name: receiverName });

          // Primary exporter
          const exporterId = `exporter-${nodeId++}`;
          nodes.push({ id: exporterId, type: "exporter", name: exporterName });

          if (includeNonSafetyProcessor) {
            // Insert a non-safety processor between receiver and exporter
            // This should NOT suppress the warning since it's not batch/memory_limiter
            const processorId = `processor-${nodeId++}`;
            nodes.push({
              id: processorId,
              type: "processor",
              name: nonSafetyProcessorName,
            });
            edges.push({
              id: `e-${edgeId++}`,
              source: receiverId,
              target: processorId,
            });
            edges.push({
              id: `e-${edgeId++}`,
              source: processorId,
              target: exporterId,
            });
          } else {
            // Direct connection: receiver → exporter
            edges.push({
              id: `e-${edgeId++}`,
              source: receiverId,
              target: exporterId,
            });
          }

          // Add extra unconnected receivers/exporters for complexity
          const seenReceivers = new Set([receiverName]);
          for (const rName of extraReceivers) {
            if (!seenReceivers.has(rName)) {
              seenReceivers.add(rName);
              nodes.push({
                id: `receiver-${nodeId++}`,
                type: "receiver",
                name: rName,
              });
            }
          }

          const seenExporters = new Set([exporterName]);
          for (const eName of extraExporters) {
            if (!seenExporters.has(eName)) {
              seenExporters.add(eName);
              nodes.push({
                id: `exporter-${nodeId++}`,
                type: "exporter",
                name: eName,
              });
            }
          }

          return { nodes, edges, receiverId, exporterId };
        }
      );
  }

  it("validatePipeline always returns a warning when a receiver connects to an exporter without batch/memory_limiter", () => {
    fc.assert(
      fc.property(missingProcessorGraphArb(), ({ nodes, edges, receiverId, exporterId }) => {
        const result = validatePipeline(nodes, edges);

        // The pipeline should NOT be valid
        expect(result.isValid).toBe(false);

        // There should be at least one warning
        expect(result.warnings.length).toBeGreaterThan(0);

        // At least one warning should reference both the receiver and exporter nodes
        const relevantWarning = result.warnings.find(
          (w) => w.nodeIds.includes(receiverId) && w.nodeIds.includes(exporterId)
        );
        expect(relevantWarning).toBeDefined();
        expect(relevantWarning!.message).toContain("Batch/Memory Limiter");
      }),
      { numRuns: 100 }
    );
  });

  it("validatePipeline returns no warning for the pair when batch processor is between receiver and exporter", () => {
    fc.assert(
      fc.property(
        fc.record({
          receiverName: fc.constantFrom(...RECEIVER_NAMES),
          exporterName: fc.constantFrom(...EXPORTER_NAMES),
          safetyProcessor: fc.constantFrom("batch", "memory_limiter"),
        }),
        ({ receiverName, exporterName, safetyProcessor }) => {
          const nodes: PipelineNode[] = [
            { id: "r1", type: "receiver", name: receiverName },
            { id: "p1", type: "processor", name: safetyProcessor },
            { id: "e1", type: "exporter", name: exporterName },
          ];
          const edges: Edge[] = [
            { id: "edge-1", source: "r1", target: "p1" },
            { id: "edge-2", source: "p1", target: "e1" },
          ];

          const result = validatePipeline(nodes, edges);

          // No warnings should exist for this receiver-exporter pair
          const relevantWarning = result.warnings.find(
            (w) => w.nodeIds.includes("r1") && w.nodeIds.includes("e1")
          );
          expect(relevantWarning).toBeUndefined();
          expect(result.isValid).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });

  it("validatePipeline warning nodeIds always contain exactly the receiver and exporter that lack safety processors", () => {
    fc.assert(
      fc.property(missingProcessorGraphArb(), ({ nodes, edges, receiverId, exporterId }) => {
        const result = validatePipeline(nodes, edges);

        // Every warning's nodeIds should contain exactly 2 IDs (receiver + exporter)
        for (const warning of result.warnings) {
          expect(warning.nodeIds).toHaveLength(2);

          // Both referenced IDs must exist in the nodes array
          const node0 = nodes.find((n) => n.id === warning.nodeIds[0]);
          const node1 = nodes.find((n) => n.id === warning.nodeIds[1]);
          expect(node0).toBeDefined();
          expect(node1).toBeDefined();

          // One should be a receiver, the other an exporter
          const types = [node0!.type, node1!.type].sort();
          expect(types).toEqual(["exporter", "receiver"]);
        }
      }),
      { numRuns: 100 }
    );
  });
});

describe("Property 2: OTel YAML Generation Produces Valid Configuration", () => {
  it("generateOtelYaml always produces parseable YAML for any valid pipeline graph", () => {
    fc.assert(
      fc.property(pipelineGraphArb(), ({ nodes, edges }) => {
        const yamlOutput = generateOtelYaml(nodes, edges);

        // Assert: output is a non-empty string
        expect(yamlOutput).toBeDefined();
        expect(typeof yamlOutput).toBe("string");
        expect(yamlOutput.length).toBeGreaterThan(0);

        // Assert: output parses as valid YAML without throwing
        const parsed = yaml.load(yamlOutput) as Record<string, unknown>;
        expect(parsed).toBeDefined();
        expect(typeof parsed).toBe("object");
      }),
      { numRuns: 100 }
    );
  });

  it("generateOtelYaml YAML output contains all node names in correct top-level sections", () => {
    fc.assert(
      fc.property(pipelineGraphArb(), ({ nodes, edges }) => {
        const yamlOutput = generateOtelYaml(nodes, edges);
        const parsed = yaml.load(yamlOutput) as Record<string, unknown>;

        // Extract nodes by type
        const receiverNodes = nodes.filter((n) => n.type === "receiver");
        const processorNodes = nodes.filter((n) => n.type === "processor");
        const exporterNodes = nodes.filter((n) => n.type === "exporter");

        // Assert: receivers section contains all receiver node names
        const receiversSection = parsed["receivers"] as Record<string, unknown> | undefined;
        expect(receiversSection).toBeDefined();
        for (const receiver of receiverNodes) {
          expect(receiversSection).toHaveProperty(receiver.name);
        }

        // Assert: processors section contains all processor node names
        const processorsSection = parsed["processors"] as Record<string, unknown> | undefined;
        if (processorNodes.length > 0) {
          expect(processorsSection).toBeDefined();
          for (const processor of processorNodes) {
            expect(processorsSection).toHaveProperty(processor.name);
          }
        }

        // Assert: exporters section contains all exporter node names
        const exportersSection = parsed["exporters"] as Record<string, unknown> | undefined;
        expect(exportersSection).toBeDefined();
        for (const exporter of exporterNodes) {
          expect(exportersSection).toHaveProperty(exporter.name);
        }

        // Assert: service.pipelines section exists
        const service = parsed["service"] as Record<string, unknown> | undefined;
        expect(service).toBeDefined();
        expect(service).toHaveProperty("pipelines");
      }),
      { numRuns: 100 }
    );
  });

  it("generateOtelYaml service.pipelines references only names that exist in top-level sections", () => {
    fc.assert(
      fc.property(pipelineGraphArb(), ({ nodes, edges }) => {
        const yamlOutput = generateOtelYaml(nodes, edges);
        const parsed = yaml.load(yamlOutput) as Record<string, unknown>;

        const receiversSection = parsed["receivers"] as Record<string, unknown>;
        const processorsSection = (parsed["processors"] as Record<string, unknown>) ?? {};
        const exportersSection = parsed["exporters"] as Record<string, unknown>;

        const service = parsed["service"] as Record<string, unknown>;
        const pipelines = service["pipelines"] as Record<
          string,
          { receivers?: string[]; processors?: string[]; exporters?: string[] }
        >;

        // Each pipeline's referenced component names must exist in their respective top-level sections
        for (const [, pipeline] of Object.entries(pipelines)) {
          if (pipeline.receivers) {
            for (const name of pipeline.receivers) {
              expect(receiversSection).toHaveProperty(name);
            }
          }
          if (pipeline.processors) {
            for (const name of pipeline.processors) {
              expect(processorsSection).toHaveProperty(name);
            }
          }
          if (pipeline.exporters) {
            for (const name of pipeline.exporters) {
              expect(exportersSection).toHaveProperty(name);
            }
          }
        }
      }),
      { numRuns: 100 }
    );
  });
});
