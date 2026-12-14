import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveTransactionProvenance,
  projectVcbomManifest,
} from './vcbomEngine';
import {
  createInitialComputeRegistry,
  GOLDEN_VCBOM_VECTORS,
  INITIAL_AUDIT_EVENTS,
  INITIAL_TRANSACTIONS,
} from '../data/vcbomPresets';
import {
  computeClaimFlowSankeyData,
  computeLatencyTrendSeries,
  computeMultiYearRoiSeries,
  computeTaintedDagGraph,
  deriveLabPipelineStages,
} from './vcbomVisualModel';

test('computeTaintedDagGraph propagates taint downstream to child nodes and edges', () => {
  const registry = createInitialComputeRegistry();

  // Clean transaction has zero tainted nodes or edges
  const cleanBundle = deriveTransactionProvenance({
    transaction: INITIAL_TRANSACTIONS[0],
    registryLockfile: registry,
  });
  const cleanGraph = computeTaintedDagGraph(cleanBundle);
  assert.equal(cleanGraph.nodes.length, 4);
  assert.ok(cleanGraph.nodes.every((n) => !n.isPathTainted));
  assert.ok(cleanGraph.edges.every((e) => !e.isTaintedEdge));

  // TXN-2026-9043 has drift at node-03-wc-fee-ml -> downstream node-04-wc-settle & edge tainted
  const driftBundle = deriveTransactionProvenance({
    transaction: INITIAL_TRANSACTIONS[2],
    registryLockfile: registry,
  });
  const driftGraph = computeTaintedDagGraph(driftBundle);
  const node3 = driftGraph.nodes.find((n) => n.node.nodeId === 'node-03-wc-fee-ml');
  const node4 = driftGraph.nodes.find((n) => n.node.nodeId === 'node-04-wc-settle');
  assert.equal(node3?.isDirectlyTainted, true);
  assert.equal(node3?.taintKind, 'drift');
  assert.equal(node4?.isDownstreamTainted, true);
  assert.equal(node4?.taintKind, 'drift');

  const edge3to4 = driftGraph.edges.find(
    (e) => e.source === 'node-03-wc-fee-ml' && e.target === 'node-04-wc-settle'
  );
  assert.equal(edge3to4?.isTaintedEdge, true);
  assert.equal(edge3to4?.taintKind, 'drift');

  // TXN-2026-9045 has Stage-0 tamper at node-02-hail-oracle -> tamper propagates downstream
  const tamperBundle = deriveTransactionProvenance({
    transaction: INITIAL_TRANSACTIONS[4],
    registryLockfile: registry,
  });
  const tamperGraph = computeTaintedDagGraph(tamperBundle);
  const hailNode = tamperGraph.nodes.find((n) => n.node.nodeId === 'node-02-hail-oracle');
  const settleNode = tamperGraph.nodes.find((n) => n.node.nodeId === 'node-03-hail-settle');
  assert.equal(hailNode?.taintKind, 'tamper');
  assert.equal(settleNode?.isPathTainted, true);
  assert.equal(settleNode?.taintKind, 'tamper');
});

test('deriveLabPipelineStages stops red at Stage-0 on adversarial vectors and passes all 4 stages on clean vectors', () => {
  const cleanProj = projectVcbomManifest(
    GOLDEN_VCBOM_VECTORS[0].payload,
    GOLDEN_VCBOM_VECTORS[0].profile
  );
  const cleanStages = deriveLabPipelineStages(cleanProj);
  assert.equal(cleanStages.failedAtIndex, null);
  assert.ok(cleanStages.stages.every((s) => s.status === 'pass'));

  const tagProj = projectVcbomManifest(
    GOLDEN_VCBOM_VECTORS[1].payload,
    GOLDEN_VCBOM_VECTORS[1].profile
  );
  const tagStages = deriveLabPipelineStages(tagProj);
  assert.equal(tagStages.failedAtIndex, 0);
  assert.equal(tagStages.stages[0].status, 'fail');
  assert.ok(tagStages.stages[0].badgeText.includes('Rank 3'));
  assert.equal(tagStages.stages[1].status, 'blocked');
  assert.equal(tagStages.stages[2].status, 'blocked');
  assert.equal(tagStages.stages[3].status, 'blocked');
});

test('computeLatencyTrendSeries, computeMultiYearRoiSeries, and computeClaimFlowSankeyData satisfy numeric invariants', () => {
  const trend = computeLatencyTrendSeries(INITIAL_AUDIT_EVENTS);
  assert.equal(trend.length, INITIAL_AUDIT_EVENTS.length);
  assert.ok(trend.every((pt) => pt.runningP95Us >= pt.latencyUs || pt.runningP95Us > 0));

  const inputs = {
    annualTransactions: 180000,
    externalComputeVendors: 14,
    avgAuditReviewCostUsd: 390,
    piiCustodyLiabilityPerRecordUsd: 165,
  };
  const roiSeries = computeMultiYearRoiSeries(inputs);
  assert.equal(roiSeries.length, 5);
  assert.ok(roiSeries[4].cumulativeSavingsUsd > roiSeries[0].cumulativeSavingsUsd);

  const sankey = computeClaimFlowSankeyData(inputs);
  assert.equal(
    sankey.verifiedCount + sankey.blockedDriftCount + sankey.blockedTamperCount,
    inputs.annualTransactions
  );
});
