import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  AdmissionProfile,
  InsuranceTransactionInput,
  VcbomComponentNode,
  computeCanonicalRootUorForTransaction,
  sha256Hex,
} from '../lib/vcbomEngine';
import {
  COMP_AUTO_RULEBOOK,
  COMP_DAMAGE_ML,
  COMP_EVIDENCE_INGEST,
  COMP_SETTLEMENT_KERNEL,
} from '../data/vcbomPresets';

interface NewTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateTransaction: (tx: InsuranceTransactionInput) => void;
}

type DefectInjection = 'none' | 'artifact_drift' | 'config_drift' | 'stage0_tag';

export const NewTransactionModal: React.FC<NewTransactionModalProps> = ({
  isOpen,
  onClose,
  onCreateTransaction,
}) => {
  const [transactionId, setTransactionId] = useState(
    `TXN-2026-${Math.floor(9100 + Math.random() * 800)}`
  );
  const [lineOfBusiness, setLineOfBusiness] = useState('Commercial Auto');
  const [transactionType, setTransactionType] = useState('Automated Claim Adjudication');
  const [policyReference, setPolicyReference] = useState('POL-AUTO-994120');
  const [amountUsd, setAmountUsd] = useState(6400);
  const [profile, setProfile] = useState<AdmissionProfile>('StrictV1');
  const [defect, setDefect] = useState<DefectInjection>('none');
  const [reviewerNote, setReviewerNote] = useState(
    'Reviewer-initiated VCBOM provenance derivation check.'
  );
  const [formError, setFormError] = useState<string | null>(null);

  if (!isOpen) return null;

  const h = (seed: string) => `sha256:${sha256Hex(seed)}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transactionId.trim() || !policyReference.trim()) {
      setFormError('Transaction ID and Policy Reference are required.');
      return;
    }
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      setFormError('Transaction amount must be greater than $0 USD.');
      return;
    }

    const bomNodes: VcbomComponentNode[] = [
      {
        nodeId: 'node-01-policy-rules',
        componentId: COMP_AUTO_RULEBOOK,
        componentName: 'Auto Policy V4.2 Excess & Coverage Rulebook',
        version: '4.2.0',
        layer: 0,
        supplier: 'Meridian Actuarial Engineering',
        runtimeEnv: 'WasmEdge-0.14-Deterministic',
        artifactUor: h('artifact:auto-rulebook:v4.2.0'),
        configUor:
          defect === 'config_drift'
            ? h('config:auto-excess-2500-unpinned')
            : h('config:auto-excess-500-usd'),
        inputUor: h(`input:policy:${policyReference}`),
        outputUor: h(`output:rules:${transactionId}`),
        parentIds: [],
        metadata: {
          policy_line: lineOfBusiness,
          ...(defect === 'stage0_tag'
            ? { vendor_note: 'Approved\u{E0041}\u{E0050}\u{E0050}\u{E0052}' }
            : {}),
        },
      },
      {
        nodeId: 'node-02-evidence-ingest',
        componentId: COMP_EVIDENCE_INGEST,
        componentName: 'Crash Photo & Telematics Canonicalizer',
        version: '2.8.1',
        layer: 1,
        supplier: 'Meridian Claims Platform',
        runtimeEnv: 'Rust-Enclave-SGX',
        artifactUor: h('artifact:evidence-ingest:v2.8.1'),
        configUor: h('config:evidence-exif-blind-ob01'),
        inputUor: h(`input:media:${transactionId}`),
        outputUor: h(`output:evidence:${transactionId}`),
        parentIds: ['node-01-policy-rules'],
        metadata: { pii_redacted: true },
      },
      {
        nodeId: 'node-03-damage-ml',
        componentId: COMP_DAMAGE_ML,
        componentName: 'Collision Repair & ADAS Parts Estimator',
        version: defect === 'artifact_drift' ? '3.9.9-unpinned' : '3.4.0',
        layer: 2,
        supplier: 'PartnerVision Auto AI',
        runtimeEnv: 'ONNX-TEE-v1.18',
        artifactUor:
          defect === 'artifact_drift'
            ? h('artifact:damage-ml:v3.9.9-unpinned')
            : h('artifact:damage-ml:v3.4.0'),
        configUor: h('config:oem-parts-catalog-2026q4'),
        inputUor: h(`output:evidence:${transactionId}`),
        outputUor: h(`output:estimate:${amountUsd}`),
        parentIds: ['node-02-evidence-ingest'],
        metadata: { deterministic_seed: true },
      },
      {
        nodeId: 'node-04-settlement-kernel',
        componentId: COMP_SETTLEMENT_KERNEL,
        componentName: 'Claims Settlement & Ledger Commit Kernel',
        version: '5.1.2',
        layer: 3,
        supplier: 'Meridian Core Treasury',
        runtimeEnv: 'Rust-Enclave-SGX',
        artifactUor: h('artifact:settlement-kernel:v5.1.2'),
        configUor: h('config:ach-dual-control-limits'),
        inputUor: h(`output:estimate:${amountUsd}`),
        outputUor: h(`output:settled:${transactionId}:${amountUsd}`),
        parentIds: ['node-01-policy-rules', 'node-03-damage-ml'],
        metadata: { amount_usd: amountUsd },
      },
    ];

    const baseTx = {
      transactionId: transactionId.trim(),
      lineOfBusiness,
      transactionType,
      policyReference: policyReference.trim(),
      amountUsd,
      submittedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      reviewPriority: defect === 'none' ? ('Routine' as const) : ('SIU Escalated' as const),
      reviewerNote: reviewerNote.trim(),
      profile,
      bomNodes,
    };

    const claimedRootUor = computeCanonicalRootUorForTransaction(baseTx);
    onCreateTransaction({
      ...baseTx,
      claimedRootUor,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-tx-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="bg-white border border-slate-200/90 rounded-2xl max-w-lg w-full overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between">
          <h2 id="new-tx-modal-title" className="text-base font-bold text-[#0F172A]">
            Ingest &amp; Derive New Transaction VCBOM
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-tx-id" className="block text-xs font-medium text-slate-700 mb-1">
                Transaction ID
              </label>
              <input
                id="new-tx-id"
                type="text"
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
            <div>
              <label
                htmlFor="new-tx-policy"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Policy Reference
              </label>
              <input
                id="new-tx-policy"
                type="text"
                value={policyReference}
                onChange={(e) => setPolicyReference(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-tx-lob" className="block text-xs font-medium text-slate-700 mb-1">
                Line of Business
              </label>
              <select
                id="new-tx-lob"
                value={lineOfBusiness}
                onChange={(e) => setLineOfBusiness(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              >
                <option value="Commercial Auto">Commercial Auto</option>
                <option value="Commercial Property">Commercial Property</option>
                <option value="Workers Compensation">Workers Compensation</option>
                <option value="Cyber Liability">Cyber Liability</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="new-tx-amount"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Transaction Amount (USD)
              </label>
              <input
                id="new-tx-amount"
                type="number"
                min={1}
                value={amountUsd}
                onChange={(e) => setAmountUsd(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="new-tx-type"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Transaction Type
              </label>
              <input
                id="new-tx-type"
                type="text"
                value={transactionType}
                onChange={(e) => setTransactionType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
            <div>
              <label
                htmlFor="new-tx-profile"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Stage-0 Profile
              </label>
              <select
                id="new-tx-profile"
                value={profile}
                onChange={(e) => setProfile(e.target.value as AdmissionProfile)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              >
                <option value="StrictV1">StrictV1 (Default)</option>
                <option value="RgiAwareV1">RgiAwareV1 (Opt-In)</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="new-tx-defect"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Provenance Test Scenario
            </label>
            <select
              id="new-tx-defect"
              value={defect}
              onChange={(e) => setDefect(e.target.value as DefectInjection)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            >
              <option value="none">Clean Pinned VCBOM (Expect VERIFIED)</option>
              <option value="artifact_drift">
                Inject Unpinned ML Model Artifact (Expect BLOCKED_DRIFT)
              </option>
              <option value="config_drift">
                Inject Policy Excess Config Drift (Expect BLOCKED_DRIFT)
              </option>
              <option value="stage0_tag">
                Inject Plane-14 Tag Block Smuggling (Expect BLOCKED_TAMPER)
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="new-tx-note"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Reviewer Audit Note
            </label>
            <input
              id="new-tx-note"
              type="text"
              value={reviewerNote}
              onChange={(e) => setReviewerNote(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>

          {formError && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-xl shadow-xs transition-colors"
            >
              Derive VCBOM &amp; Add to Queue
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
