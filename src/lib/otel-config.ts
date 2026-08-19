/**
 * OpenTelemetry Collector Config Generator and Pipeline Validator
 *
 * Converts a visual node graph (receivers, processors, exporters) and edges
 * into a valid otel-collector-config.yaml structure, and validates pipeline
 * topology for common misconfigurations.
 */

import * as yaml from "js-yaml";
import type { Edge } from "@xyflow/react";

export interface PipelineNode {
  id: string;
  type: "receiver" | "processor" | "exporter";
  name: string; // e.g., "otlp", "batch", "datadog"
}

export interface PipelineValidation {
  isValid: boolean;
  warnings: Array<{ message: string; nodeIds: string[] }>;
}

/** Default receiver configurations by name */
const RECEIVER_CONFIGS: Record<string, Record<string, unknown>> = {
  otlp: { protocols: { grpc: { endpoint: "0.0.0.0:4317" }, http: { endpoint: "0.0.0.0:4318" } } },
  prometheus: { config: { scrape_configs: [{ job_name: "otel-collector", scrape_interval: "10s" }] } },
  jaeger: { protocols: { thrift_http: { endpoint: "0.0.0.0:14268" } } },
};

/** Default processor configurations by name */
const PROCESSOR_CONFIGS: Record<string, Record<string, unknown>> = {
  batch: { timeout: "5s", send_batch_size: 512 },
  memory_limiter: { check_interval: "1s", limit_mib: 512, spike_limit_mib: 128 },
  attributes: { actions: [{ key: "pii.redacted", value: true, action: "upsert" }] },
};

/** Default exporter configurations by name */
const EXPORTER_CONFIGS: Record<string, Record<string, unknown>> = {
  datadog: { api: { key: "${DD_API_KEY}" } },
  prometheus: { endpoint: "0.0.0.0:8889" },
  clickhouse: { endpoint: "tcp://localhost:9000", database: "otel" },
  cloudwatch: { region: "us-east-1", namespace: "OTel" },
};

/**
 * Represents a derived pipeline with its constituent component names.
 */
interface DerivedPipeline {
  receivers: string[];
  processors: string[];
  exporters: string[];
}

/**
 * Derive pipelines from the graph topology.
 *
 * Walks from each receiver through connected processors to exporters,
 * building ordered pipeline definitions based on edge connectivity.
 */
function derivePipelines(
  nodes: PipelineNode[],
  edges: Edge[]
): DerivedPipeline[] {
  const receivers = nodes.filter((n) => n.type === "receiver");
  const exporters = nodes.filter((n) => n.type === "exporter");

  // Build adjacency list (source → targets)
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const targets = adjacency.get(edge.source) ?? [];
    targets.push(edge.target);
    adjacency.set(edge.source, targets);
  }

  // Node lookup by ID
  const nodeMap = new Map<string, PipelineNode>();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
  }

  const pipelines: DerivedPipeline[] = [];
  const exporterIds = new Set(exporters.map((e) => e.id));

  // For each receiver, trace paths to exporters
  for (const receiver of receivers) {
    const reachableProcessors = new Set<string>();
    const reachableExporters = new Set<string>();

    // BFS from receiver
    const visited = new Set<string>();
    const queue = [receiver.id];
    visited.add(receiver.id);

    while (queue.length > 0) {
      const current = queue.shift()!;
      const neighbors = adjacency.get(current) ?? [];

      for (const neighbor of neighbors) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);

        const neighborNode = nodeMap.get(neighbor);
        if (!neighborNode) continue;

        if (neighborNode.type === "processor") {
          reachableProcessors.add(neighborNode.name);
          queue.push(neighbor);
        } else if (exporterIds.has(neighbor)) {
          reachableExporters.add(neighborNode.name);
        }
      }
    }

    if (reachableExporters.size > 0) {
      pipelines.push({
        receivers: [receiver.name],
        processors: Array.from(reachableProcessors),
        exporters: Array.from(reachableExporters),
      });
    }
  }

  return pipelines;
}

/**
 * Build receiver configuration section from pipeline nodes.
 */
function buildReceiverConfig(
  receivers: PipelineNode[]
): Record<string, Record<string, unknown>> {
  const config: Record<string, Record<string, unknown>> = {};
  for (const receiver of receivers) {
    config[receiver.name] = RECEIVER_CONFIGS[receiver.name] ?? {};
  }
  return config;
}

/**
 * Build processor configuration section from pipeline nodes.
 */
function buildProcessorConfig(
  processors: PipelineNode[]
): Record<string, Record<string, unknown>> {
  const config: Record<string, Record<string, unknown>> = {};
  for (const processor of processors) {
    config[processor.name] = PROCESSOR_CONFIGS[processor.name] ?? {};
  }
  return config;
}

/**
 * Build exporter configuration section from pipeline nodes.
 */
function buildExporterConfig(
  exporters: PipelineNode[]
): Record<string, Record<string, unknown>> {
  const config: Record<string, Record<string, unknown>> = {};
  for (const exporter of exporters) {
    config[exporter.name] = EXPORTER_CONFIGS[exporter.name] ?? {};
  }
  return config;
}

/**
 * Build service pipelines section from derived pipelines.
 */
function buildServicePipelines(
  pipelines: DerivedPipeline[]
): Record<string, { receivers: string[]; processors: string[]; exporters: string[] }> {
  const servicePipelines: Record<
    string,
    { receivers: string[]; processors: string[]; exporters: string[] }
  > = {};

  if (pipelines.length === 1) {
    servicePipelines["traces"] = pipelines[0]!;
  } else {
    for (let i = 0; i < pipelines.length; i++) {
      const pipeline = pipelines[i]!;
      const name = i === 0 ? "traces" : `traces/${i}`;
      servicePipelines[name] = pipeline;
    }
  }

  return servicePipelines;
}

/**
 * Generate a valid OpenTelemetry Collector YAML configuration from
 * a visual graph of pipeline nodes and edges.
 *
 * Algorithm:
 * 1. Categorize nodes into receivers, processors, exporters
 * 2. Derive pipeline topology from edges
 * 3. Build configuration sections with sensible defaults
 * 4. Serialize to YAML string
 */
export function generateOtelYaml(nodes: PipelineNode[], edges: Edge[]): string {
  const receivers = nodes.filter((n) => n.type === "receiver");
  const processors = nodes.filter((n) => n.type === "processor");
  const exporters = nodes.filter((n) => n.type === "exporter");

  const pipelines = derivePipelines(nodes, edges);

  const config: Record<string, unknown> = {
    receivers: buildReceiverConfig(receivers),
    processors: buildProcessorConfig(processors),
    exporters: buildExporterConfig(exporters),
    service: { pipelines: buildServicePipelines(pipelines) },
  };

  return yaml.dump(config, { lineWidth: 120, noRefs: true, sortKeys: false });
}

/**
 * Check if there is an intermediate processor between two nodes.
 *
 * Traverses all paths from source to target and checks if any path
 * passes through a processor with a name in the required set.
 */
function hasIntermediateProcessor(
  sourceId: string,
  targetId: string,
  edges: Edge[],
  nodeMap: Map<string, PipelineNode>,
  requiredProcessors: string[]
): boolean {
  // Build adjacency list
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const targets = adjacency.get(edge.source) ?? [];
    targets.push(edge.target);
    adjacency.set(edge.source, targets);
  }

  // DFS from source, looking for paths to target that pass through required processors
  const stack: Array<{ nodeId: string; foundProcessor: boolean }> = [
    { nodeId: sourceId, foundProcessor: false },
  ];
  const visited = new Set<string>();

  while (stack.length > 0) {
    const { nodeId, foundProcessor } = stack.pop()!;

    if (nodeId === targetId) {
      if (foundProcessor) return true;
      continue;
    }

    const visitKey = `${nodeId}:${foundProcessor}`;
    if (visited.has(visitKey)) continue;
    visited.add(visitKey);

    const neighbors = adjacency.get(nodeId) ?? [];
    for (const neighbor of neighbors) {
      const neighborNode = nodeMap.get(neighbor);
      if (!neighborNode) continue;

      const isRequiredProcessor =
        neighborNode.type === "processor" &&
        requiredProcessors.includes(neighborNode.name);

      stack.push({
        nodeId: neighbor,
        foundProcessor: foundProcessor || isRequiredProcessor,
      });
    }
  }

  return false;
}

/**
 * Get exporters directly reachable from a receiver (possibly through
 * processors, but we check all paths for required intermediaries separately).
 */
function getReachableExporters(
  receiverId: string,
  edges: Edge[],
  nodeMap: Map<string, PipelineNode>
): PipelineNode[] {
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const targets = adjacency.get(edge.source) ?? [];
    targets.push(edge.target);
    adjacency.set(edge.source, targets);
  }

  const exporters: PipelineNode[] = [];
  const visited = new Set<string>();
  const queue = [receiverId];
  visited.add(receiverId);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbors = adjacency.get(current) ?? [];

    for (const neighbor of neighbors) {
      if (visited.has(neighbor)) continue;
      visited.add(neighbor);

      const node = nodeMap.get(neighbor);
      if (!node) continue;

      if (node.type === "exporter") {
        exporters.push(node);
      } else {
        queue.push(neighbor);
      }
    }
  }

  return exporters;
}

/**
 * Validate a pipeline topology for common misconfigurations.
 *
 * Currently checks:
 * - Receivers connected to exporters without a batch or memory_limiter
 *   processor in between (may drop spans during traffic spikes)
 *
 * Returns validation result with warnings indicating problematic node pairs.
 */
export function validatePipeline(
  nodes: PipelineNode[],
  edges: Edge[]
): PipelineValidation {
  const warnings: Array<{ message: string; nodeIds: string[] }> = [];

  const receivers = nodes.filter((n) => n.type === "receiver");
  const nodeMap = new Map<string, PipelineNode>();
  for (const node of nodes) {
    nodeMap.set(node.id, node);
  }

  const requiredProcessors = ["batch", "memory_limiter"];

  for (const receiver of receivers) {
    const reachableExporters = getReachableExporters(
      receiver.id,
      edges,
      nodeMap
    );

    for (const exporter of reachableExporters) {
      const hasRequired = hasIntermediateProcessor(
        receiver.id,
        exporter.id,
        edges,
        nodeMap,
        requiredProcessors
      );

      if (!hasRequired) {
        warnings.push({
          message:
            "Receiver connected directly to Exporter without Batch/Memory Limiter processor. This may drop spans during traffic spikes.",
          nodeIds: [receiver.id, exporter.id],
        });
      }
    }
  }

  return {
    isValid: warnings.length === 0,
    warnings,
  };
}
