import React, { useMemo } from 'react';
import dagre from '@dagrejs/dagre';
import {
  Background,
  BackgroundVariant,
  Controls,
  Edge,
  Handle,
  MarkerType,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from '@xyflow/react';
import { AlertTriangle, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { BOM_LAYER_LABELS, BomLayer } from '../lib/vcbomEngine';
import { TaintedDagEdgeInfo, TaintedDagNodeInfo } from '../lib/vcbomVisualModel';

interface VcbomFlowNodeData extends Record<string, unknown> {
  info: TaintedDagNodeInfo;
  isSelected: boolean;
  onInspectNode: (nodeId: string) => void;
}

type VcbomFlowNode = Node<VcbomFlowNodeData, 'vcbomNode'>;

const NODE_WIDTH = 244;
const NODE_HEIGHT = 128;

const LAYER_SHORT_NAMES: Record<BomLayer, string> = {
  0: 'Layer 0 · Policy',
  1: 'Layer 1 · Evidence',
  2: 'Layer 2 · Model',
  3: 'Layer 3 · Settlement',
};

const VcbomCustomNode: React.FC<NodeProps<VcbomFlowNode>> = ({ data }) => {
  const { info, isSelected, onInspectNode } = data;
  const { node, isDirectlyTainted, isDownstreamTainted, taintKind, shortArtifactUor, shortNodeUor } =
    info;

  const isTamper = taintKind === 'tamper' || node.nodeStatus === 'STAGE0_REFUSED';
  const isDrift = !isTamper && (isDirectlyTainted || isDownstreamTainted);

  const ringClass = isTamper
    ? 'border-[#B91C1C]/80 ring-2 ring-[#B91C1C]/15 bg-[#FEF2F2]/60'
    : isDrift
      ? 'border-[#D95D24] ring-2 ring-[#D95D24]/15 bg-[#FFF7ED]/70'
      : 'border-[#1F8A5B]/55 ring-2 ring-[#1F8A5B]/10 bg-white';

  const selectedClass = isSelected
    ? 'shadow-md outline-2 outline-[#2563EB] outline-offset-2'
    : 'shadow-[0_1px_3px_0_rgba(15,23,42,0.06)]';

  const statusBadgeText =
    node.nodeStatus === 'VERIFIED'
      ? isDownstreamTainted
        ? 'TAINTED_INPUT'
        : 'VERIFIED'
      : node.nodeStatus;

  return (
    <div className="relative">
      <Handle
        type="target"
        position={Position.Left}
        className="!w-2.5 !h-2.5 !bg-slate-400 !border-2 !border-white"
      />
      <button
        type="button"
        onClick={() => onInspectNode(node.nodeId)}
        aria-label={`Inspect ${node.componentName}, status ${statusBadgeText}`}
        className={`nodrag text-left w-[244px] rounded-2xl border p-3.5 transition-all cursor-pointer hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${ringClass} ${selectedClass}`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
          <span className="text-slate-500 truncate">{LAYER_SHORT_NAMES[node.layer]}</span>
          <span
            className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded-full border shrink-0 text-[10px] ${
              isTamper
                ? 'bg-red-50 text-[#B91C1C] border-red-200'
                : isDrift
                  ? 'bg-[#D95D24]/10 text-[#D95D24] border-[#D95D24]/25'
                  : 'bg-[#1F8A5B]/10 text-[#1F8A5B] border-[#1F8A5B]/25'
            }`}
          >
            {isTamper ? (
              node.nodeStatus === 'STAGE0_REFUSED' ? (
                <XCircle className="w-3 h-3" />
              ) : (
                <ShieldAlert className="w-3 h-3" />
              )
            ) : isDrift ? (
              <AlertTriangle className="w-3 h-3" />
            ) : (
              <CheckCircle2 className="w-3 h-3" />
            )}
            {statusBadgeText}
          </span>
        </div>

        <div className="mt-2 text-xs font-bold text-[#0F172A] leading-snug line-clamp-2">
          {node.componentName}
        </div>

        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
          <span className="truncate max-w-[140px]">{node.runtimeEnv}</span>
          <span className="font-mono text-slate-600 shrink-0">v{node.version}</span>
        </div>

        <div className="mt-2 pt-2 border-t border-slate-200/70 space-y-0.5 text-[10px] font-mono tabular-nums text-slate-600">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">ART</span>
            <span className="truncate">{shortArtifactUor}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">UOR</span>
            <span className="truncate font-semibold text-[#0F172A]">{shortNodeUor}</span>
          </div>
        </div>
      </button>
      <Handle
        type="source"
        position={Position.Right}
        className="!w-2.5 !h-2.5 !bg-slate-400 !border-2 !border-white"
      />
    </div>
  );
};

const nodeTypes = {
  vcbomNode: VcbomCustomNode,
};

interface VcbomCausalDagProps {
  graphNodes: TaintedDagNodeInfo[];
  graphEdges: TaintedDagEdgeInfo[];
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
}

export const VcbomCausalDag: React.FC<VcbomCausalDagProps> = ({
  graphNodes,
  graphEdges,
  selectedNodeId,
  onSelectNode,
}) => {
  const { rfNodes, rfEdges } = useMemo(() => {
    const g = new dagre.graphlib.Graph();
    g.setDefaultEdgeLabel(() => ({}));
    g.setGraph({
      rankdir: 'LR',
      nodesep: 44,
      ranksep: 68,
      marginx: 24,
      marginy: 24,
    });

    for (const info of graphNodes) {
      g.setNode(info.node.nodeId, { width: NODE_WIDTH, height: NODE_HEIGHT });
    }
    for (const edge of graphEdges) {
      g.setEdge(edge.source, edge.target);
    }

    dagre.layout(g);

    // Deterministic 4-layer swimlane X coordinates paired with Dagre topological Y coordinates
    const laneX: Record<BomLayer, number> = {
      0: 24,
      1: 316,
      2: 608,
      3: 900,
    };

    // Guard against overlapping Y values inside the same swimlane column
    const laneYTracker = new Map<BomLayer, number[]>();

    const nodes: VcbomFlowNode[] = graphNodes.map((info) => {
      const dagrePos = g.node(info.node.nodeId);
      const layer = info.node.layer;
      let y = dagrePos ? dagrePos.y - NODE_HEIGHT / 2 : 36;
      const usedYs = laneYTracker.get(layer) ?? [];
      while (usedYs.some((uy) => Math.abs(uy - y) < NODE_HEIGHT + 24)) {
        y += NODE_HEIGHT + 28;
      }
      usedYs.push(y);
      laneYTracker.set(layer, usedYs);

      return {
        id: info.node.nodeId,
        type: 'vcbomNode',
        position: { x: laneX[layer] ?? 24, y },
        data: {
          info,
          isSelected: info.node.nodeId === selectedNodeId,
          onInspectNode: onSelectNode,
        },
        draggable: false,
      };
    });

    const edges: Edge[] = graphEdges.map((edge) => {
      const strokeColor =
        edge.taintKind === 'tamper'
          ? '#B91C1C'
          : edge.taintKind === 'drift'
            ? '#D95D24'
            : '#64748B';

      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: 'smoothstep',
        animated: edge.isTaintedEdge,
        className: edge.isTaintedEdge ? 'vcbom-edge-tainted' : undefined,
        style: {
          stroke: strokeColor,
          strokeWidth: edge.isTaintedEdge ? 2.5 : 1.75,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
          width: 16,
          height: 16,
        },
      };
    });

    return { rfNodes: nodes, rfEdges: edges };
  }, [graphNodes, graphEdges, selectedNodeId, onSelectNode]);

  return (
    <div className="space-y-3">
      {/* 4-Swimlane Header Guide */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] font-medium text-slate-600">
        {([0, 1, 2, 3] as BomLayer[]).map((layer) => (
          <div
            key={layer}
            className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 truncate"
          >
            {BOM_LAYER_LABELS[layer]}
          </div>
        ))}
      </div>

      {/* React Flow Interactive Canvas */}
      <div
        data-testid="vcbom-dag-canvas"
        className="w-full h-[360px] rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden"
      >
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.16 }}
          minZoom={0.45}
          maxZoom={1.4}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={true}
          onNodeClick={(_, node) => onSelectNode(node.id)}
        >
          <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#cbd5e1" />
          <Controls showInteractive={false} className="!bg-white !border-slate-200 !shadow-sm" />
        </ReactFlow>
      </div>
    </div>
  );
};
