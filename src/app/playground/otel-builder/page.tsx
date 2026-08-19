"use client";

import { useCallback, useMemo, useRef, useState, type DragEvent } from "react";
import {
  ReactFlow,
  useNodesState,
  useEdgesState,
  addEdge,
  Background,
  Controls,
  type Node,
  type Edge,
  type OnConnect,
  type NodeTypes,
  type Connection,
  Handle,
  Position,
  useReactFlow,
  ReactFlowProvider,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { toast } from "sonner";
import {
  generateOtelYaml,
  validatePipeline,
  type PipelineNode,
} from "@/lib/otel-config";

// --- Types ---

interface NodeTemplate {
  id: string;
  label: string;
  category: "receiver" | "processor" | "exporter";
}

// --- Sidebar node catalog ---

const receiverTemplates: NodeTemplate[] = [
  { id: "otlp", label: "OTLP", category: "receiver" },
  { id: "prometheus", label: "Prometheus", category: "receiver" },
  { id: "jaeger", label: "Jaeger", category: "receiver" },
];

const processorTemplates: NodeTemplate[] = [
  { id: "batch", label: "Batch", category: "processor" },
  { id: "memory-limiter", label: "Memory Limiter", category: "processor" },
  { id: "attributes", label: "Attributes/PII Redactor", category: "processor" },
];

const exporterTemplates: NodeTemplate[] = [
  { id: "datadog", label: "Datadog", category: "exporter" },
  { id: "prometheus", label: "Prometheus", category: "exporter" },
  { id: "clickhouse", label: "ClickHouse", category: "exporter" },
  { id: "cloudwatch", label: "CloudWatch", category: "exporter" },
];

// --- Utility functions ---

/**
 * Maps React Flow nodes to PipelineNode format expected by otel-config lib.
 */
function toPipelineNodes(nodes: Node[]): PipelineNode[] {
  return nodes.map((n) => ({
    id: n.id,
    type: n.data.category as PipelineNode["type"],
    name: nodeIdToName(n.id),
  }));
}

/**
 * Converts a node ID like "receiver-otlp-1" to the canonical name
 * used by the otel-config lib (e.g. "otlp", "memory_limiter").
 */
function nodeIdToName(id: string): string {
  const name = id
    .replace(/^(receiver|processor|exporter)-/, "")
    .replace(/-\d+$/, "");
  return name.replace(/-/g, "_");
}

/**
 * Validates edge connections: only allows downstream flow.
 * receiver → processor, processor → exporter, receiver → exporter
 */
function isValidConnection(connection: Connection, nodes: Node[]): boolean {
  const sourceNode = nodes.find((n) => n.id === connection.source);
  const targetNode = nodes.find((n) => n.id === connection.target);
  if (!sourceNode || !targetNode) return false;

  const sourceCategory = sourceNode.data.category as string;
  const targetCategory = targetNode.data.category as string;

  if (sourceCategory === "receiver" && targetCategory === "processor") return true;
  if (sourceCategory === "receiver" && targetCategory === "exporter") return true;
  if (sourceCategory === "processor" && targetCategory === "exporter") return true;

  return false;
}

// --- Color config ---

const categoryColors = {
  receiver: {
    border: "border-blue-500",
    dot: "bg-blue-500",
    text: "text-blue-400",
    shadow: "shadow-blue-500/20",
  },
  processor: {
    border: "border-amber-500",
    dot: "bg-amber-500",
    text: "text-amber-400",
    shadow: "shadow-amber-500/20",
  },
  exporter: {
    border: "border-emerald-500",
    dot: "bg-emerald-500",
    text: "text-emerald-400",
    shadow: "shadow-emerald-500/20",
  },
};

// --- Custom node component ---

function PipelineNodeComponent({
  data,
}: {
  data: { label: string; category: string };
}) {
  const colors = categoryColors[data.category as keyof typeof categoryColors];

  return (
    <div
      className={`rounded-lg border-2 ${colors.border} bg-[var(--card)] px-4 py-2 text-sm text-[var(--card-foreground)] shadow-md ${colors.shadow}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!bg-[var(--muted)] !w-2.5 !h-2.5 !border-[var(--border)]"
      />
      <div className="flex items-center gap-2">
        <span className={`inline-block h-2 w-2 rounded-full ${colors.dot}`} />
        <span className="font-mono text-xs">{data.label}</span>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!bg-[var(--muted)] !w-2.5 !h-2.5 !border-[var(--border)]"
      />
    </div>
  );
}

const nodeTypes: NodeTypes = {
  pipelineNode: PipelineNodeComponent,
};

// --- Sidebar component ---

function Sidebar() {
  const onDragStart = (
    event: DragEvent<HTMLDivElement>,
    template: NodeTemplate,
  ) => {
    event.dataTransfer.setData(
      "application/otel-node",
      JSON.stringify(template),
    );
    event.dataTransfer.effectAllowed = "move";
  };

  return (
    <aside className="w-56 shrink-0 border-r border-border bg-[var(--surface)] overflow-y-auto">
      <div className="p-4 border-b border-border">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
          Components
        </h2>
        <p className="mt-1 text-[10px] text-muted/70">
          Drag onto canvas to add
        </p>
      </div>

      {/* Receivers */}
      <div className="p-3">
        <h3
          className={`text-[10px] font-semibold uppercase tracking-wider mb-2 ${categoryColors.receiver.text}`}
        >
          Receivers
        </h3>
        <div className="space-y-1.5">
          {receiverTemplates.map((t) => (
            <div
              key={t.id}
              draggable
              onDragStart={(e) => onDragStart(e, t)}
              className="flex items-center gap-2 px-3 py-2 rounded-md border border-blue-500/30 bg-blue-500/5 cursor-grab active:cursor-grabbing hover:bg-blue-500/10 transition-colors"
            >
              <span className="inline-block h-2 w-2 rounded-full bg-blue-500" />
              <span className="font-mono text-xs text-[var(--foreground)]">
                {t.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Processors */}
      <div className="p-3 pt-0">
        <h3
          className={`text-[10px] font-semibold uppercase tracking-wider mb-2 ${categoryColors.processor.text}`}
        >
          Processors
        </h3>
        <div className="space-y-1.5">
          {processorTemplates.map((t) => (
            <div
              key={t.id}
              draggable
              onDragStart={(e) => onDragStart(e, t)}
              className="flex items-center gap-2 px-3 py-2 rounded-md border border-amber-500/30 bg-amber-500/5 cursor-grab active:cursor-grabbing hover:bg-amber-500/10 transition-colors"
            >
              <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
              <span className="font-mono text-xs text-[var(--foreground)]">
                {t.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Exporters */}
      <div className="p-3 pt-0">
        <h3
          className={`text-[10px] font-semibold uppercase tracking-wider mb-2 ${categoryColors.exporter.text}`}
        >
          Exporters
        </h3>
        <div className="space-y-1.5">
          {exporterTemplates.map((t) => (
            <div
              key={t.id}
              draggable
              onDragStart={(e) => onDragStart(e, t)}
              className="flex items-center gap-2 px-3 py-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 cursor-grab active:cursor-grabbing hover:bg-emerald-500/10 transition-colors"
            >
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
              <span className="font-mono text-xs text-[var(--foreground)]">
                {t.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}

// --- Main flow component (needs ReactFlow context) ---

function OTelBuilderFlow() {
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition } = useReactFlow();
  const [nodeCounter, setNodeCounter] = useState(0);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Connection handler with validation
  const onConnect: OnConnect = useCallback(
    (connection) => {
      if (!isValidConnection(connection as Connection, nodes)) {
        toast.error(
          "Invalid connection. Flow must be: Receiver → Processor → Exporter",
        );
        return;
      }
      setEdges((eds) => addEdge(connection, eds));
    },
    [setEdges, nodes],
  );

  // Validate connections as user drags edges
  const handleIsValidConnection = useCallback(
    (connection: Edge | Connection) => {
      return isValidConnection(connection as Connection, nodes);
    },
    [nodes],
  );

  // Handle drop from sidebar
  const onDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();

      const data = event.dataTransfer.getData("application/otel-node");
      if (!data) return;

      const template: NodeTemplate = JSON.parse(data);

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const newId = `${template.category}-${template.id}-${nodeCounter}`;
      setNodeCounter((c) => c + 1);

      const newNode: Node = {
        id: newId,
        type: "pipelineNode",
        position,
        data: { label: template.label, category: template.category },
      };

      setNodes((nds) => [...nds, newNode]);
    },
    [screenToFlowPosition, nodeCounter, setNodes],
  );

  // Convert React Flow nodes to PipelineNode format for the lib
  const pipelineNodes = useMemo(() => toPipelineNodes(nodes), [nodes]);

  // Run validation on every node/edge change
  const validation = useMemo(
    () => validatePipeline(pipelineNodes, edges),
    [pipelineNodes, edges],
  );

  // Generate YAML in real-time as the graph changes
  const yamlOutput = useMemo(
    () => generateOtelYaml(pipelineNodes, edges),
    [pipelineNodes, edges],
  );

  // Copy YAML to clipboard with toast feedback
  const handleCopyYaml = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(yamlOutput);
      toast.success("YAML copied to clipboard");
    } catch {
      toast.error("Failed to copy to clipboard");
    }
  }, [yamlOutput]);

  return (
    <div className="flex flex-1 flex-col h-full">
      <header className="border-b border-border px-6 py-4">
        <h1 className="font-mono text-lg font-semibold">
          OTel Pipeline Visualizer
        </h1>
        <p className="mt-1 text-sm text-muted">
          Drag components from the sidebar onto the canvas, then draw edges to
          build your collector pipeline.
        </p>
      </header>

      {/* Column legend */}
      <div className="flex border-b border-border px-6 py-2 text-xs font-mono text-muted gap-4">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-blue-500" />
          <span className="text-blue-400">Receivers</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
          <span className="text-amber-400">Processors</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
          <span className="text-emerald-400">Exporters</span>
        </span>
      </div>

      {/* Main content: sidebar + canvas + YAML panel */}
      <div className="flex flex-1 min-h-[500px]">
        {/* Sidebar */}
        <Sidebar />

        {/* React Flow canvas */}
        <div
          className="flex-1 relative"
          ref={reactFlowWrapper}
          onDragOver={onDragOver}
          onDrop={onDrop}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={handleIsValidConnection}
            nodeTypes={nodeTypes}
            fitView
            proOptions={{ hideAttribution: true }}
            className="bg-[var(--surface)]"
          >
            <Background color="#27272a" gap={20} />
            <Controls className="!bg-[var(--card)] !border-[var(--border)] !shadow-lg [&>button]:!bg-[var(--card)] [&>button]:!border-[var(--border)] [&>button]:!text-[var(--foreground)] [&>button:hover]:!bg-[var(--background)]" />
          </ReactFlow>

          {/* Validation warnings overlay */}
          {validation.warnings.length > 0 && (
            <div className="absolute top-3 left-3 z-10 max-w-sm space-y-2">
              {validation.warnings.map((warning, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2 shadow-lg shadow-amber-500/5"
                >
                  <span className="mt-0.5 inline-block h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_2px_rgba(251,191,36,0.6)]" />
                  <span className="text-xs text-amber-200 leading-snug">
                    {warning.message}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Empty state hint */}
          {nodes.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="text-center text-muted/50">
                <p className="text-sm font-mono">Drop components here</p>
                <p className="text-xs mt-1">
                  Drag receivers, processors, and exporters from the sidebar
                </p>
              </div>
            </div>
          )}
        </div>

        {/* YAML Preview panel */}
        <div className="w-[340px] flex flex-col border-l border-border bg-[var(--card)]">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="font-mono text-xs font-semibold text-muted uppercase tracking-wider">
              Generated YAML
            </h2>
            <button
              onClick={handleCopyYaml}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-[var(--surface)] px-2.5 py-1.5 text-xs font-mono text-[var(--foreground)] transition-colors hover:bg-[var(--background)] hover:border-emerald-500/50 active:scale-95"
              title="Copy YAML to clipboard"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-3.5 w-3.5"
              >
                <path
                  fillRule="evenodd"
                  d="M15.988 3.012A2.25 2.25 0 0018 5.25v6.5A2.25 2.25 0 0015.75 14H13.5v-3.379a3 3 0 00-.879-2.121l-3.12-3.121a3 3 0 00-1.402-.791 2.252 2.252 0 011.913-1.576A2.25 2.25 0 0112.25 1h1.5a2.25 2.25 0 012.238 2.012zM11.5 3.25a.75.75 0 00-.75-.75h-1.5a.75.75 0 00-.75.75v.25h3v-.25z"
                  clipRule="evenodd"
                />
                <path d="M3.5 6A1.5 1.5 0 002 7.5v9A1.5 1.5 0 003.5 18h7a1.5 1.5 0 001.5-1.5v-5.879a1.5 1.5 0 00-.44-1.06l-3.12-3.122A1.5 1.5 0 007.378 7H3.5z" />
              </svg>
              Copy
            </button>
          </div>
          <div className="flex-1 overflow-auto p-4">
            <pre className="font-mono text-xs leading-relaxed text-emerald-300/90 whitespace-pre-wrap break-words">
              {yamlOutput || "# Drop nodes and connect them to generate YAML"}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Page export (wraps with ReactFlowProvider) ---

export default function OTelBuilderPage() {
  return (
    <ReactFlowProvider>
      <OTelBuilderFlow />
    </ReactFlowProvider>
  );
}
