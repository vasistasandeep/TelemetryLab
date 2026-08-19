"use client";

import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  type Node,
  type Edge,
  type NodeProps,
  Handle,
  Position,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { TopologyNode } from "@/lib/llm-schema";

interface TopologyGraphProps {
  nodes: TopologyNode[];
}

const STATUS_COLORS: Record<TopologyNode["status"], string> = {
  healthy: "#10b981",
  warning: "#f59e0b",
  critical: "#ef4444",
};

const STATUS_BG: Record<TopologyNode["status"], string> = {
  healthy: "rgba(16, 185, 129, 0.15)",
  warning: "rgba(245, 158, 11, 0.15)",
  critical: "rgba(239, 68, 68, 0.15)",
};

function TopologyNodeComponent({ data }: NodeProps) {
  const status = data.status as TopologyNode["status"];
  const label = data.label as string;
  const color = STATUS_COLORS[status];
  const bg = STATUS_BG[status];
  const isCritical = status === "critical";

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border-2 px-4 py-3 min-w-[100px] ${isCritical ? "animate-pulse" : ""}`}
      style={{
        borderColor: color,
        backgroundColor: bg,
      }}
    >
      <Handle type="target" position={Position.Left} className="opacity-0" />
      <div
        className="w-8 h-8 rounded-full flex items-center justify-center mb-1.5"
        style={{ backgroundColor: color }}
      >
        <span className="text-xs font-bold text-white">
          {label.charAt(0).toUpperCase()}
        </span>
      </div>
      <span className="text-xs font-mono text-card-foreground text-center leading-tight">
        {label}
      </span>
      <span
        className="text-[10px] font-semibold capitalize mt-0.5"
        style={{ color }}
      >
        {status}
      </span>
      <Handle type="source" position={Position.Right} className="opacity-0" />
    </div>
  );
}

const nodeTypes = { topology: TopologyNodeComponent };

export function TopologyGraph({ nodes }: TopologyGraphProps) {
  const { flowNodes, flowEdges } = useMemo(() => {
    const COLS = Math.ceil(Math.sqrt(nodes.length));
    const X_GAP = 180;
    const Y_GAP = 120;

    const flowNodes: Node[] = nodes.map((node, idx) => {
      const col = idx % COLS;
      const row = Math.floor(idx / COLS);
      return {
        id: node.id,
        type: "topology",
        position: { x: col * X_GAP, y: row * Y_GAP },
        data: { label: node.label, status: node.status },
        draggable: false,
      };
    });

    // Connect nodes sequentially to show topology flow
    const flowEdges: Edge[] = nodes.slice(0, -1).map((node, idx) => {
      const nextNode = nodes[idx + 1]!;
      return {
        id: `e-${node.id}-${nextNode.id}`,
        source: node.id,
        target: nextNode.id,
        animated: true,
        style: { stroke: "#6366f1", strokeWidth: 1.5 },
      };
    });

    return { flowNodes, flowEdges };
  }, [nodes]);

  if (nodes.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[200px] text-muted text-sm">
        No topology data available.
      </div>
    );
  }

  return (
    <div className="w-full h-[280px] rounded-lg border border-border bg-card overflow-hidden">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        proOptions={{ hideAttribution: true }}
        panOnDrag={false}
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
      >
        <Background color="#27272a" gap={20} size={1} />
      </ReactFlow>
    </div>
  );
}
