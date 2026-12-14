import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  GitBranch,
  Layers,
  Lock,
  PanelRightOpen,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  BOM_LAYER_LABELS,
  ComputeRegistryLockfile,
  InsuranceTransactionInput,
  ProvenanceVerdict,
  VcbomComponentNode,
  VcbomDerivationBundle,
  deriveTransactionProvenance,
  sha256Hex,
  verifyTransactionProvenanceOffline,
} from '../lib/vcbomEngine';
import { computeTaintedDagGraph } from '../lib/vcbomVisualModel';
import { VcbomCausalDag } from './VcbomCausalDag';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from './ui/sheet';

interface ProvenanceReviewWorkspaceProps {
  transactions: InsuranceTransactionInput[];
  registryLockfile: ComputeRegistryLockfile;
  onUpdateTransaction: (tx: InsuranceTransactionInput) => void;
  onResetWorkspace: () => void;
  onNavigateToRegistry: () => void;
}

export const ProvenanceReviewWorkspace: React.FC<ProvenanceReviewWorkspaceProps> = ({
  transactions,
  registryLockfile,
  onUpdateTransaction,
  onResetWorkspace,
  onNavigateToRegistry,
}) => {
  const [selectedTxId, setSelectedTxId] = useState<string>(
    transactions[0]?.transactionId ?? ''
  );
  const [verdictFilter, setVerdictFilter] = useState<'ALL' | ProvenanceVerdict>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('');
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);

  // Offline 5-step reviewer drills
  const [permuteBomDrill, setPermuteBomDrill] = useState(false);
  const [tamperMerkleDrill, setTamperMerkleDrill] = useState(false);
  const [tamperStatementDrill, setTamperStatementDrill] = useState(false);

  // Derive provenance deterministically for every transaction in the queue
  const derivedQueue = useMemo(() => {
    return transactions.map((tx) => ({
      transaction: tx,
      bundle: deriveTransactionProvenance({
        transaction: tx,
        registryLockfile,
      }),
    }));
  }, [transactions, registryLockfile]);

  const queueStats = useMemo(() => {
    let verified = 0;
    let flagged = 0;
    for (const item of derivedQueue) {
      if (item.bundle.verdict === 'VERIFIED') verified += 1;
      else flagged += 1;
    }
    return { total: derivedQueue.length, verified, flagged };
  }, [derivedQueue]);

  const filteredQueue = useMemo(() => {
    return derivedQueue.filter(({ transaction, bundle }) => {
      if (verdictFilter !== 'ALL' && bundle.verdict !== verdictFilter) return false;
      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      return (
        transaction.transactionId.toLowerCase().includes(q) ||
        transaction.lineOfBusiness.toLowerCase().includes(q) ||
        transaction.policyReference.toLowerCase().includes(q) ||
        transaction.transactionType.toLowerCase().includes(q) ||
        (bundle.derivedRootUor ?? '').toLowerCase().includes(q) ||
        transaction.claimedRootUor.toLowerCase().includes(q)
      );
    });
  }, [derivedQueue, verdictFilter, searchTerm]);

  const activeEntry = useMemo(() => {
    return (
      derivedQueue.find((d) => d.transaction.transactionId === selectedTxId) ??
      filteredQueue[0] ??
      derivedQueue[0]
    );
  }, [derivedQueue, filteredQueue, selectedTxId]);

  const activeBundle: VcbomDerivationBundle | undefined = activeEntry?.bundle;
  const activeTx: InsuranceTransactionInput | undefined = activeEntry?.transaction;

  const taintedDag = useMemo(() => {
    if (!activeBundle) return null;
    return computeTaintedDagGraph(activeBundle);
  }, [activeBundle]);

  const activeNode = useMemo(() => {
    if (!activeBundle) return undefined;
    return (
      activeBundle.nodeProvenance.find((n) => n.nodeId === selectedNodeId) ??
      activeBundle.nodeProvenance.find((n) => n.nodeStatus !== 'VERIFIED') ??
      activeBundle.nodeProvenance[0]
    );
  }, [activeBundle, selectedNodeId]);

  const offlineVerification = useMemo(() => {
    if (!activeBundle) return null;
    return verifyTransactionProvenanceOffline(activeBundle, registryLockfile, {
      permuteBomOrder: permuteBomDrill,
      tamperMerkleRoot: tamperMerkleDrill,
      tamperStatementBytes: tamperStatementDrill,
    });
  }, [
    activeBundle,
    registryLockfile,
    permuteBomDrill,
    tamperMerkleDrill,
    tamperStatementDrill,
  ]);

  const handleSelectTransaction = (txId: string) => {
    setSelectedTxId(txId);
    setSelectedNodeId('');
    setPermuteBomDrill(false);
    setTamperMerkleDrill(false);
    setTamperStatementDrill(false);
  };

  const handleSelectDagNode = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    setIsInspectorOpen(true);
  };

  const handleMutateNode = (
    nodeId: string,
    mutationType: 'artifact' | 'config' | 'stage0_bidi'
  ) => {
    if (!activeTx) return;
    const updatedNodes: VcbomComponentNode[] = activeTx.bomNodes.map((n) => {
      if (n.nodeId !== nodeId) return n;
      if (mutationType === 'artifact') {
        return {
          ...n,
          version: `${n.version}-mutated`,
          artifactUor: `sha256:${sha256Hex(`tampered-artifact:${n.nodeId}:${Date.now()}`)}`,
        };
      }
      if (mutationType === 'config') {
        return {
          ...n,
          configUor: `sha256:${sha256Hex(`tampered-config:${n.nodeId}:${Date.now()}`)}`,
        };
      }
      return {
        ...n,
        metadata: {
          ...n.metadata,
          spoofed_override: 'Excess \u202e005$ USD',
        },
      };
    });

    onUpdateTransaction({
      ...activeTx,
      bomNodes: updatedNodes,
    });
    setPermuteBomDrill(false);
    setTamperMerkleDrill(false);
    setTamperStatementDrill(false);
  };

  const handleExportVcbomBundle = () => {
    if (!activeBundle) return;
    const payload = {
      bundle_id: activeBundle.bundleId,
      transaction_id: activeBundle.transaction.transactionId,
      verdict: activeBundle.verdict,
      claimed_root_uor: activeBundle.claimedRootUor,
      derived_root_uor: activeBundle.derivedRootUor,
      vcbom_nodes: activeBundle.nodeProvenance.map((n) => ({
        node_id: n.nodeId,
        component_id: n.componentId,
        version: n.version,
        supplier: n.supplier,
        status: n.nodeStatus,
        derived_node_uor: n.derivedNodeUor,
        artifact_uor: n.artifactUor,
        config_uor: n.configUor,
        parent_ids: n.parentIdsSorted,
      })),
      in_toto_statement: activeBundle.statement,
      dsse_pae_preview: activeBundle.paePreview,
      dsse_signature_hex: activeBundle.dsseSignatureHex,
      c2sp_merkle_root: activeBundle.merkleRootHex,
      holo_header: activeBundle.holoHeaderHex,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeBundle.bundleId.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {/* Page Header & Workspace Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 mb-1.5">
            <span>Meridian Insurance Audit Desk</span>
            <span aria-hidden="true">·</span>
            <span>Verified Compute Bill of Materials (VCBOM)</span>
            <span aria-hidden="true">·</span>
            <span>UOR-ADDR Deterministic Provenance</span>
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
            Insurance Transaction Provenance Review
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">
            Derive end-to-end transaction provenance bottom-up from each transaction&apos;s compute
            Bill of Materials using 71-byte UOR Hashes, Stage-0 admission gates, and approved
            registry pins.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onNavigateToRegistry}
            className="px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-slate-200 rounded-xl shadow-xs hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Inspect Compute Registry
          </button>
          <button
            type="button"
            onClick={onResetWorkspace}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Queue
          </button>
        </div>
      </div>

      {/* 4-Column Operational KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Review queue metrics">
        <div className="bg-white border border-slate-200/85 rounded-2xl p-5 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Transactions in Queue</p>
            <span className="w-8 h-8 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4 h-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] font-mono tabular-nums">
            {queueStats.total}
          </p>
          <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {queueStats.verified} verified provenance
          </p>
        </div>
        <div className="bg-white border border-slate-200/85 rounded-2xl p-5 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Flagged for Review</p>
            <span className="w-8 h-8 rounded-xl bg-[#D95D24]/10 text-[#D95D24] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#D95D24] font-mono tabular-nums">
            {queueStats.flagged}
          </p>
          <p className="mt-1 text-xs text-slate-500">Drift, Stage-0, or root mismatch</p>
        </div>
        <div className="bg-white border border-slate-200/85 rounded-2xl p-5 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Pinned Compute Artifacts</p>
            <span className="w-8 h-8 rounded-xl bg-[#0F172A]/6 text-[#0F172A] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] font-mono tabular-nums">
            {Object.keys(registryLockfile.pins).length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Locked in .vcbom-pins.json</p>
        </div>
        <div className="bg-white border border-slate-200/85 rounded-2xl p-5 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">PII Exposed in VCBOM</p>
            <span className="w-8 h-8 rounded-xl bg-[#1F8A5B]/10 text-[#1F8A5B] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold text-[#1F8A5B] font-mono tabular-nums">
            0 Bytes
          </p>
          <p className="mt-1 text-xs text-slate-500">Redacted := Withheld (OB-01)</p>
        </div>
      </section>

      {/* Master-Detail Provenance Review Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Transaction Review Queue */}
        <section
          aria-label="Transaction Review Queue"
          className="lg:col-span-4 bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] overflow-hidden"
        >
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Transaction Review Queue</h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {filteredQueue.length} shown
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search transactions"
                placeholder="Search ID, policy, LOB, or UOR..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>

            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'VERIFIED', label: 'Verified' },
                  { id: 'BLOCKED_DRIFT', label: 'Drift' },
                  { id: 'BLOCKED_TAMPER', label: 'Tamper' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVerdictFilter(tab.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    verdictFilter === tab.id
                      ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredQueue.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-xs font-medium text-slate-700">
                  No transactions match the active filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setVerdictFilter('ALL');
                    setSearchTerm('');
                  }}
                  className="text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              filteredQueue.map(({ transaction, bundle }) => {
                const isSelected = transaction.transactionId === activeTx?.transactionId;
                return (
                  <button
                    key={transaction.transactionId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectTransaction(transaction.transactionId)}
                    className={`w-full text-left p-4 transition-colors ${
                      isSelected
                        ? 'bg-[#2563EB]/[0.05] shadow-[inset_3px_0_0_0_#2563EB]'
                        : 'bg-white hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F172A] tabular-nums">
                        {transaction.transactionId}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${
                          bundle.verdict === 'VERIFIED'
                            ? 'bg-[#1F8A5B]/10 text-[#1F8A5B] border-[#1F8A5B]/25'
                            : bundle.verdict === 'BLOCKED_DRIFT'
                              ? 'bg-[#D95D24]/10 text-[#D95D24] border-[#D95D24]/25'
                              : 'bg-red-50 text-[#B91C1C] border-red-200'
                        }`}
                      >
                        {bundle.verdict === 'VERIFIED' && <CheckCircle2 className="w-3 h-3" />}
                        {bundle.verdict === 'BLOCKED_DRIFT' && (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        {bundle.verdict === 'BLOCKED_TAMPER' && (
                          <ShieldAlert className="w-3 h-3" />
                        )}
                        {bundle.verdict}
                      </span>
                    </div>

                    <div className="mt-1 text-xs font-medium text-slate-800">
                      {transaction.lineOfBusiness} · {transaction.transactionType}
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono tabular-nums text-slate-700 font-semibold">
                        ${transaction.amountUsd.toLocaleString()} USD
                      </span>
                      <span className="font-mono text-[11px] truncate max-w-[140px] tabular-nums">
                        {bundle.derivedRootUor ?? transaction.claimedRootUor}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Column: Selected Transaction Root Summary & Interactive 4-Layer DAG */}
        {activeBundle && activeTx && taintedDag && (
          <div className="lg:col-span-8 space-y-6">
            {/* Root UOR & Verdict Summary Card */}
            <section className="bg-white border border-slate-200/85 rounded-2xl p-6 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="flex items-start gap-3.5">
                  {activeBundle.verdict === 'VERIFIED' && (
                    <span className="w-10 h-10 rounded-xl bg-[#1F8A5B]/10 text-[#1F8A5B] flex items-center justify-center shrink-0 mt-0.5">
                      <ShieldCheck className="w-5 h-5" />
                    </span>
                  )}
                  {activeBundle.verdict === 'BLOCKED_DRIFT' && (
                    <span className="w-10 h-10 rounded-xl bg-[#D95D24]/10 text-[#D95D24] flex items-center justify-center shrink-0 mt-0.5">
                      <AlertTriangle className="w-5 h-5" />
                    </span>
                  )}
                  {activeBundle.verdict === 'BLOCKED_TAMPER' && (
                    <span className="w-10 h-10 rounded-xl bg-red-50 text-[#B91C1C] flex items-center justify-center shrink-0 mt-0.5">
                      <ShieldAlert className="w-5 h-5" />
                    </span>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-medium">
                      <span className="font-mono text-[#0F172A] font-semibold">
                        {activeTx.transactionId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{activeTx.policyReference}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeTx.reviewPriority}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        ${activeTx.amountUsd.toLocaleString()} USD
                      </span>
                    </div>
                    <h2
                      data-testid="tx-verdict-heading"
                      className={`text-lg font-bold mt-1 ${
                        activeBundle.verdict === 'VERIFIED'
                          ? 'text-[#1F8A5B]'
                          : activeBundle.verdict === 'BLOCKED_DRIFT'
                            ? 'text-[#D95D24]'
                            : 'text-[#B91C1C]'
                      }`}
                    >
                      {activeBundle.verdict === 'VERIFIED' &&
                        'VERIFIED — Full VCBOM Compute Provenance Confirmed'}
                      {activeBundle.verdict === 'BLOCKED_DRIFT' &&
                        'BLOCKED_DRIFT — Unpinned Model or Policy Config Detected'}
                      {activeBundle.verdict === 'BLOCKED_TAMPER' &&
                        'BLOCKED_TAMPER — Stage-0 Gate or Root UOR Mismatch'}
                    </h2>
                    <p className="text-xs text-slate-600 mt-1">{activeTx.reviewerNote}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsInspectorOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0"
                  >
                    <PanelRightOpen className="w-3.5 h-3.5" />
                    Inspect &amp; 5-Step Proof
                  </button>
                  <button
                    type="button"
                    onClick={handleExportVcbomBundle}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export VCBOM JSON
                  </button>
                </div>
              </div>

              {activeBundle.blockedReason && (
                <div
                  role="alert"
                  className={`p-4 rounded-xl border text-xs ${
                    activeBundle.verdict === 'BLOCKED_DRIFT'
                      ? 'bg-[#D95D24]/[0.06] border-[#D95D24]/25 text-[#9A3412]'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <div className="font-semibold">Fail-Closed Review Finding</div>
                  <div className="mt-1 font-mono break-all">{activeBundle.blockedReason}</div>
                </div>
              )}

              {/* Root UOR Hash Comparison */}
              <div className="divide-y divide-slate-100 border border-slate-200/90 rounded-xl text-xs overflow-hidden">
                <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="font-medium text-slate-600 shrink-0">
                    Ledger Claimed Root UOR
                  </span>
                  <span className="font-mono text-[11px] text-[#0F172A] break-all tabular-nums">
                    {activeBundle.claimedRootUor}
                  </span>
                </div>
                <div
                  className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    activeBundle.rootHashMatchesClaimed ? 'bg-[#1F8A5B]/[0.05]' : 'bg-red-50/70'
                  }`}
                >
                  <span className="font-medium text-slate-600 shrink-0">
                    Derived VCBOM Root UOR
                  </span>
                  <span className="font-mono text-[11px] text-[#0F172A] break-all tabular-nums">
                    {activeBundle.derivedRootUor ??
                      'Refused at Stage-0 before root UOR hash derivation'}
                  </span>
                </div>
                <div className="p-3 flex items-center justify-between gap-2 bg-[#F8FAFC]">
                  <span className="font-medium text-slate-600">
                    Derivation Latency &amp; Blindness
                  </span>
                  <span className="inline-flex items-center gap-2 font-mono text-[11px] text-slate-700 tabular-nums">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    {activeBundle.derivationDurationUs} µs · Payload: Withheld (OB-01)
                  </span>
                </div>
              </div>
            </section>

            {/* Interactive 4-Layer Causal DAG Canvas */}
            <section className="bg-white border border-slate-200/85 rounded-2xl p-6 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                    <GitBranch className="w-4 h-4" />
                  </span>
                  <div>
                    <h3 className="text-base font-semibold text-[#0F172A]">
                      4-Layer VCBOM Causal DAG &amp; Node UOR Derivation
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Click any compute node in the graph to open the slide-over inspector, simulate
                      tampering, or run the 5-step offline proof
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-mono text-slate-600 tabular-nums shrink-0">
                  {activeBundle.nodeProvenance.length} compute nodes
                </span>
              </div>

              <VcbomCausalDag
                graphNodes={taintedDag.nodes}
                graphEdges={taintedDag.edges}
                selectedNodeId={activeNode?.nodeId ?? ''}
                onSelectNode={handleSelectDagNode}
              />

              {/* Compact Bottom Strip: Active Node + Offline Proof Summary + Slide-Over Trigger */}
              {activeNode && offlineVerification && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-600">
                    <span className="font-semibold text-[#0F172A]">
                      Selected: {activeNode.componentName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-500">
                      {BOM_LAYER_LABELS[activeNode.layer]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      data-testid="offline-verifier-verdict"
                      className={`font-mono font-semibold px-2.5 py-0.5 rounded-full border text-[11px] ${
                        offlineVerification.verdict === 'VERIFIED'
                          ? 'bg-[#1F8A5B]/10 text-[#1F8A5B] border-[#1F8A5B]/25'
                          : offlineVerification.verdict === 'BLOCKED_DRIFT'
                            ? 'bg-[#D95D24]/10 text-[#D95D24] border-[#D95D24]/25'
                            : 'bg-red-50 text-[#B91C1C] border-red-200'
                      }`}
                    >
                      Offline Proof: {offlineVerification.verdict} (
                      {offlineVerification.steps.filter((s) => s.passed).length}/
                      {offlineVerification.steps.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsInspectorOpen(true)}
                    className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline whitespace-nowrap self-start sm:self-auto"
                  >
                    Open Node Inspector &amp; Tamper Drills →
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Slide-Over Sheet: Node Inspector, Tamper Drills & 5-Step Offline Proof */}
      <Sheet open={isInspectorOpen} onOpenChange={setIsInspectorOpen}>
        <SheetContent side="right" className="overflow-y-auto p-0">
          {activeBundle && activeTx && activeNode && (
            <>
              <SheetHeader>
                <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                  <span>{activeTx.transactionId}</span>
                  <span aria-hidden="true">·</span>
                  <span>{BOM_LAYER_LABELS[activeNode.layer]}</span>
                </div>
                <SheetTitle>{activeNode.componentName}</SheetTitle>
                <SheetDescription>{activeNode.detail}</SheetDescription>
              </SheetHeader>

              <div className="p-6 space-y-6">
                {/* Node Quick-Switch Tabs */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Compute Nodes in {activeTx.transactionId}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeBundle.nodeProvenance.map((n) => {
                      const active = n.nodeId === activeNode.nodeId;
                      return (
                        <button
                          key={n.nodeId}
                          type="button"
                          onClick={() => setSelectedNodeId(n.nodeId)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-xl border transition-colors ${
                            active
                              ? 'bg-[#2563EB]/10 border-[#2563EB] text-[#0F172A]'
                              : n.nodeStatus !== 'VERIFIED'
                                ? 'bg-[#D95D24]/10 border-[#D95D24]/30 text-[#9A3412] hover:bg-[#D95D24]/15'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          L{n.layer} · {n.componentId.split('/').pop()}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Tamper Drills */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Adversarial Mutation &amp; Drift Drills
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleMutateNode(activeNode.nodeId, 'artifact')}
                      className="px-3 py-1.5 text-xs font-medium text-[#9A3412] bg-[#D95D24]/10 border border-[#D95D24]/25 rounded-xl hover:bg-[#D95D24]/15 transition-colors whitespace-nowrap"
                    >
                      Simulate Artifact Swap
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMutateNode(activeNode.nodeId, 'config')}
                      className="px-3 py-1.5 text-xs font-medium text-[#9A3412] bg-[#D95D24]/10 border border-[#D95D24]/25 rounded-xl hover:bg-[#D95D24]/15 transition-colors whitespace-nowrap"
                    >
                      Simulate Config Drift
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMutateNode(activeNode.nodeId, 'stage0_bidi')}
                      className="px-3 py-1.5 text-xs font-medium text-red-900 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 transition-colors whitespace-nowrap"
                    >
                      Inject Bidi RLO Tamper
                    </button>
                  </div>
                </div>

                {/* Cryptographic UOR Pin Table */}
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs overflow-hidden">
                  <div className="p-3 bg-[#F8FAFC] font-semibold text-[#0F172A] flex items-center justify-between">
                    <span>Node Cryptographic Provenance</span>
                    <span className="font-mono text-slate-500">{activeNode.runtimeEnv}</span>
                  </div>
                  <div className="p-3 flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-600">Artifact UOR</span>
                      <span
                        className={
                          activeNode.artifactPinMatch
                            ? 'text-[#1F8A5B] font-semibold'
                            : 'text-[#B91C1C] font-semibold'
                        }
                      >
                        {activeNode.artifactPinMatch ? 'Pin Match' : 'DRIFT'}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#0F172A] break-all tabular-nums">
                      {activeNode.artifactUor}
                    </span>
                  </div>
                  <div className="p-3 flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-600">Policy Config UOR</span>
                      <span
                        className={
                          activeNode.configPinMatch
                            ? 'text-[#1F8A5B] font-semibold'
                            : 'text-[#B91C1C] font-semibold'
                        }
                      >
                        {activeNode.configPinMatch ? 'Pin Match' : 'DRIFT'}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#0F172A] break-all tabular-nums">
                      {activeNode.configUor}
                    </span>
                  </div>
                  <div className="p-3 flex flex-col gap-1">
                    <span className="font-medium text-slate-600">Input → Output UOR</span>
                    <span className="font-mono text-[11px] text-slate-700 break-all tabular-nums">
                      {activeNode.inputUor.slice(0, 26)}… → {activeNode.outputUor.slice(0, 26)}…
                    </span>
                  </div>
                  <div className="p-3 flex flex-col gap-1">
                    <span className="font-medium text-slate-600">Derived Node UOR</span>
                    <span className="font-mono text-[11px] text-[#0F172A] break-all tabular-nums">
                      {activeNode.derivedNodeUor ??
                        `Refused: ${activeNode.admission.reason} (Rank ${activeNode.admission.rank})`}
                    </span>
                  </div>
                </div>

                {/* 5-Step Zero-Network Offline Provenance Verifier */}
                {offlineVerification && (
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#0F172A]">
                          5-Step Zero-Network Offline Proof
                        </h3>
                        <p className="text-xs text-slate-500">
                          Independent SIU / regulator check (WT-04)
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-semibold font-mono px-2.5 py-0.5 rounded-full border ${
                          offlineVerification.verdict === 'VERIFIED'
                            ? 'bg-[#1F8A5B]/10 text-[#1F8A5B] border-[#1F8A5B]/25'
                            : offlineVerification.verdict === 'BLOCKED_DRIFT'
                              ? 'bg-[#D95D24]/10 text-[#D95D24] border-[#D95D24]/25'
                              : 'bg-red-50 text-[#B91C1C] border-red-200'
                        }`}
                      >
                        {offlineVerification.verdict}
                      </span>
                    </div>

                    {activeBundle.statement && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPermuteBomDrill((v) => !v)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                            permuteBomDrill
                              ? 'bg-[#2563EB]/10 border-[#2563EB] text-[#0F172A]'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          {permuteBomDrill
                            ? 'Permuted BOM Order: ON'
                            : 'Permute BOM Order (NR-03)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTamperMerkleDrill((v) => !v)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                            tamperMerkleDrill
                              ? 'bg-red-50 border-red-600 text-red-800'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {tamperMerkleDrill
                            ? 'Merkle Tampered (R5)'
                            : 'Tamper Merkle Root (R5)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTamperStatementDrill((v) => !v)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                            tamperStatementDrill
                              ? 'bg-red-50 border-red-600 text-red-800'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {tamperStatementDrill
                            ? 'Statement Bytes Altered'
                            : 'Tamper Statement Bytes'}
                        </button>
                      </div>
                    )}

                    <div className="space-y-2">
                      {offlineVerification.steps.map((st) => (
                        <div
                          key={st.step}
                          className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                            st.passed
                              ? 'bg-[#F8FAFC] border-slate-200'
                              : 'bg-red-50 border-red-200'
                          }`}
                        >
                          {st.passed ? (
                            <CheckCircle2 className="w-4 h-4 text-[#1F8A5B] shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900">
                                Step {st.step}: {st.title}
                              </span>
                              <span className="text-[11px] font-mono text-slate-500">
                                {st.register}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5">{st.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};
