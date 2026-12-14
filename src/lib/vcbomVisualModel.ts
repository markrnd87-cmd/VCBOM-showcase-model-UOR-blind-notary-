import {
  DerivedNodeProvenance,
  HostEffectEvent,
  ManifestProjectionResult,
  VcbomDerivationBundle,
  VcbomRoiInputs,
  computeVcbomRoi,
} from './vcbomEngine';

export interface TaintedDagNodeInfo {
  node: DerivedNodeProvenance;
  isDirectlyTainted: boolean;
  isDownstreamTainted: boolean;
  isPathTainted: boolean;
  taintKind: 'none' | 'drift' | 'tamper';
  shortArtifactUor: string;
  shortNodeUor: string;
}

export interface TaintedDagEdgeInfo {
  id: string;
  source: string;
  target: string;
  isTaintedEdge: boolean;
  taintKind: 'none' | 'drift' | 'tamper';
}

export function formatShortUor(uor: string | null | undefined, head = 15, tail = 6): string {
  if (!uor) return 'REFUSED_STAGE0';
  if (uor.length <= head + tail + 3) return uor;
  return `${uor.slice(0, head)}…${uor.slice(-tail)}`;
}

export function computeTaintedDagGraph(bundle: VcbomDerivationBundle): {
  nodes: TaintedDagNodeInfo[];
  edges: TaintedDagEdgeInfo[];
} {
  const ordered = [...bundle.nodeProvenance].sort((a, b) =>
    a.layer !== b.layer ? a.layer - b.layer : a.nodeId.localeCompare(b.nodeId)
  );

  const taintByNodeId = new Map<string, 'none' | 'drift' | 'tamper'>();

  for (const n of ordered) {
    const directKind: 'none' | 'drift' | 'tamper' =
      n.nodeStatus === 'STAGE0_REFUSED'
        ? 'tamper'
        : n.nodeStatus !== 'VERIFIED'
          ? 'drift'
          : 'none';

    let inheritedKind: 'none' | 'drift' | 'tamper' = 'none';
    for (const pid of n.parentIdsSorted) {
      const pKind = taintByNodeId.get(pid) ?? 'none';
      if (pKind === 'tamper') inheritedKind = 'tamper';
      else if (pKind === 'drift' && inheritedKind === 'none') inheritedKind = 'drift';
    }

    const effectiveKind =
      directKind === 'tamper' || inheritedKind === 'tamper'
        ? 'tamper'
        : directKind === 'drift' || inheritedKind === 'drift'
          ? 'drift'
          : 'none';

    taintByNodeId.set(n.nodeId, effectiveKind);
  }

  const nodes: TaintedDagNodeInfo[] = ordered.map((n) => {
    const isDirectlyTainted = n.nodeStatus !== 'VERIFIED';
    const taintKind = taintByNodeId.get(n.nodeId) ?? 'none';
    const isPathTainted = taintKind !== 'none';
    const isDownstreamTainted = !isDirectlyTainted && isPathTainted;

    return {
      node: n,
      isDirectlyTainted,
      isDownstreamTainted,
      isPathTainted,
      taintKind,
      shortArtifactUor: formatShortUor(n.artifactUor),
      shortNodeUor: formatShortUor(n.derivedNodeUor),
    };
  });

  const edges: TaintedDagEdgeInfo[] = [];
  for (const n of ordered) {
    for (const pid of n.parentIdsSorted) {
      const parentTaint = taintByNodeId.get(pid) ?? 'none';
      const childTaint = taintByNodeId.get(n.nodeId) ?? 'none';
      const edgeTaint =
        parentTaint === 'tamper'
          ? 'tamper'
          : parentTaint === 'drift'
            ? 'drift'
            : childTaint !== 'none' && n.nodeStatus !== 'VERIFIED'
              ? 'none'
              : 'none';
      edges.push({
        id: `${pid}->${n.nodeId}`,
        source: pid,
        target: n.nodeId,
        isTaintedEdge: edgeTaint !== 'none',
        taintKind: edgeTaint,
      });
    }
  }

  return { nodes, edges };
}

export interface LatencyTrendPoint {
  index: number;
  label: string;
  transactionId: string;
  constructor: string;
  latencyUs: number;
  runningP95Us: number;
  verdict: HostEffectEvent['verdict'];
}

export function computeLatencyTrendSeries(events: HostEffectEvent[]): LatencyTrendPoint[] {
  const chronological = [...events].reverse();
  const seenLatencies: number[] = [];

  return chronological.map((ev, idx) => {
    seenLatencies.push(ev.latencyUs);
    const sorted = [...seenLatencies].sort((a, b) => a - b);
    const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    const timePart = ev.timestampUtc.includes('T')
      ? ev.timestampUtc.split('T')[1].replace('Z', '').slice(0, 5)
      : `#${idx + 1}`;

    return {
      index: idx + 1,
      label: `${timePart} · ${ev.transactionId.replace('TXN-2026-', '')}`,
      transactionId: ev.transactionId,
      constructor: ev.constructor,
      latencyUs: ev.latencyUs,
      runningP95Us: sorted[p95Idx],
      verdict: ev.verdict,
    };
  });
}

export type PipelineStageStatus = 'pass' | 'fail' | 'blocked';

export interface PipelineStageState {
  id: 'stage0' | 'jcs' | 'sha256' | 'dsse';
  title: string;
  subtitle: string;
  register: string;
  status: PipelineStageStatus;
  badgeText: string;
}

export function deriveLabPipelineStages(projection: ManifestProjectionResult): {
  stages: PipelineStageState[];
  failedAtIndex: number | null;
} {
  const stage0Passed = projection.admission.admitted;
  const jcsPassed = stage0Passed && projection.ok;
  const shaPassed = jcsPassed && Boolean(projection.uorHash);
  const dssePassed = shaPassed;

  const stages: PipelineStageState[] = [
    {
      id: 'stage0',
      title: 'Stage-0 Gate',
      subtitle: 'Unicode 17.0.0 Admission',
      register: projection.admission.register ?? 'UR-01..UR-12',
      status: stage0Passed ? 'pass' : 'fail',
      badgeText: stage0Passed
        ? 'Admitted'
        : `Rank ${projection.admission.rank} · ${projection.admission.reason}`,
    },
    {
      id: 'jcs',
      title: 'RFC 8785 JCS',
      subtitle: 'UTF-8 Sort & Strip NR-02',
      register: 'NR-01, NR-03',
      status: !stage0Passed ? 'blocked' : jcsPassed ? 'pass' : 'fail',
      badgeText: !stage0Passed
        ? 'Halted at Stage-0'
        : jcsPassed
          ? `${projection.jcsBytesLength} B canonical`
          : projection.errorCode ?? 'Refused',
    },
    {
      id: 'sha256',
      title: 'SHA-256 UOR',
      subtitle: '71-Byte Canonical Address',
      register: 'NR-06',
      status: shaPassed ? 'pass' : 'blocked',
      badgeText: shaPassed && projection.uorHash ? formatShortUor(projection.uorHash, 14, 6) : 'Unreached',
    },
    {
      id: 'dsse',
      title: 'DSSE / RFC 6962',
      subtitle: 'Offline Inclusion Proof',
      register: 'NR-09, NR-10',
      status: dssePassed ? 'pass' : 'blocked',
      badgeText: dssePassed ? 'Ready to Seal' : 'Fail-Closed',
    },
  ];

  const failedIdx = stages.findIndex((s) => s.status === 'fail');
  return {
    stages,
    failedAtIndex: failedIdx === -1 ? null : failedIdx,
  };
}

export interface MultiYearRoiPoint {
  year: string;
  yearNum: number;
  baselineManualCostUsd: number;
  vcbomAutomatedCostUsd: number;
  annualNetSavingsUsd: number;
  cumulativeSavingsUsd: number;
}

export function computeMultiYearRoiSeries(inputs: VcbomRoiInputs): MultiYearRoiPoint[] {
  const baseRoi = computeVcbomRoi(inputs);
  const annualReviews = Math.round(inputs.annualTransactions * 0.055);
  const year1ManualReviewCost = annualReviews * inputs.avgAuditReviewCostUsd;
  const year1BaselineExposure =
    year1ManualReviewCost + baseRoi.piiLiabilityAvoidedUsd + baseRoi.unpinnedComputeRiskMitigatedUsd;
  const year1ResidualCost =
    Math.round(year1ManualReviewCost * 0.24) + baseRoi.suggestedCommonsBackingUsd;

  let cumulative = 0;
  const growthFactor = 1.05;
  const series: MultiYearRoiPoint[] = [];

  for (let yr = 1; yr <= 5; yr++) {
    const scale = Math.pow(growthFactor, yr - 1);
    const baseline = Math.round(year1BaselineExposure * scale);
    const vcbom = Math.round(year1ResidualCost * Math.pow(1.02, yr - 1));
    const net = Math.max(0, baseline - vcbom);
    cumulative += net;

    series.push({
      year: `Year ${yr}`,
      yearNum: yr,
      baselineManualCostUsd: baseline,
      vcbomAutomatedCostUsd: vcbom,
      annualNetSavingsUsd: net,
      cumulativeSavingsUsd: cumulative,
    });
  }

  return series;
}

export interface SankeyNodeItem {
  name: string;
}

export interface SankeyLinkItem {
  source: string;
  target: string;
  value: number;
}

export function computeClaimFlowSankeyData(inputs: VcbomRoiInputs): {
  nodes: SankeyNodeItem[];
  links: SankeyLinkItem[];
  verifiedCount: number;
  blockedDriftCount: number;
  blockedTamperCount: number;
} {
  const total = Math.max(1000, Math.round(inputs.annualTransactions));
  // Deterministic realistic split based on vendor count (more external compute vendors -> slightly higher drift interception)
  const driftRate = Math.min(0.06, 0.015 + inputs.externalComputeVendors * 0.0005);
  const tamperRate = 0.008;

  const blockedTamperCount = Math.round(total * tamperRate);
  const blockedDriftCount = Math.round(total * driftRate);
  const verifiedCount = total - blockedTamperCount - blockedDriftCount;

  // Layer 0 -> Layer 1 (Stage-0 Tamper blocks part of traffic at Evidence Ingest)
  const afterStage0 = total - blockedTamperCount;
  // Layer 1 -> Layer 2 (External ML/Model compute evaluates remaining; drift intercepted at Layer 2)
  const afterModelDrift = afterStage0 - blockedDriftCount;

  const nodes: SankeyNodeItem[] = [
    { name: 'Layer 0 · Policy Rules' },
    { name: 'Layer 1 · Evidence Ingest' },
    { name: 'Layer 2 · Model Compute' },
    { name: 'Layer 3 · Settlement Kernel' },
    { name: 'Verified Auto-Settled' },
    { name: 'Blocked Drift (SIU)' },
    { name: 'Blocked Tamper (Stage-0)' },
  ];

  const links: SankeyLinkItem[] = [
    {
      source: 'Layer 0 · Policy Rules',
      target: 'Layer 1 · Evidence Ingest',
      value: total,
    },
    {
      source: 'Layer 1 · Evidence Ingest',
      target: 'Blocked Tamper (Stage-0)',
      value: blockedTamperCount,
    },
    {
      source: 'Layer 1 · Evidence Ingest',
      target: 'Layer 2 · Model Compute',
      value: afterStage0,
    },
    {
      source: 'Layer 2 · Model Compute',
      target: 'Blocked Drift (SIU)',
      value: blockedDriftCount,
    },
    {
      source: 'Layer 2 · Model Compute',
      target: 'Layer 3 · Settlement Kernel',
      value: afterModelDrift,
    },
    {
      source: 'Layer 3 · Settlement Kernel',
      target: 'Verified Auto-Settled',
      value: verifiedCount,
    },
  ];

  return {
    nodes,
    links,
    verifiedCount,
    blockedDriftCount,
    blockedTamperCount,
  };
}
