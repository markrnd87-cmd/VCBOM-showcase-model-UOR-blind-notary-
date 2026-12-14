/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  ComputeRegistryLockfile,
  HostEffectEvent,
  InsuranceTransactionInput,
  deriveTransactionProvenance,
} from './lib/vcbomEngine';
import {
  INITIAL_AUDIT_EVENTS,
  INITIAL_TRANSACTIONS,
  createInitialComputeRegistry,
} from './data/vcbomPresets';
import { ProvenanceReviewWorkspace } from './components/ProvenanceReviewWorkspace';
import { ComputeRegistryView } from './components/ComputeRegistryView';
import { UorDerivationLabView } from './components/UorDerivationLabView';
import { InsurerEconomicsView } from './components/InsurerEconomicsView';
import { NewTransactionModal } from './components/NewTransactionModal';

type ActiveTab = 'review' | 'registry' | 'lab' | 'standard';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (
        tabParam === 'review' ||
        tabParam === 'registry' ||
        tabParam === 'lab' ||
        tabParam === 'standard'
      ) {
        return tabParam;
      }
    }
    return 'review';
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      document.documentElement.scrollTop = 0;
    }
  }, [activeTab]);

  const [registryLockfile, setRegistryLockfile] = useState<ComputeRegistryLockfile>(() =>
    createInitialComputeRegistry()
  );
  const [transactions, setTransactions] = useState<InsuranceTransactionInput[]>(
    () => INITIAL_TRANSACTIONS
  );
  const [auditEvents, setAuditEvents] = useState<HostEffectEvent[]>(INITIAL_AUDIT_EVENTS);
  const [workspaceSessionKey, setWorkspaceSessionKey] = useState(0);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  const handleUpdateTransaction = (updatedTx: InsuranceTransactionInput) => {
    setTransactions((prev) =>
      prev.map((tx) => (tx.transactionId === updatedTx.transactionId ? updatedTx : tx))
    );
    const derived = deriveTransactionProvenance({
      transaction: updatedTx,
      registryLockfile,
      timestampUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    });
    setAuditEvents((prev) => [...derived.hostEffects, ...prev].slice(0, 50));
  };

  const handleCreateTransaction = (newTx: InsuranceTransactionInput) => {
    setTransactions((prev) => [newTx, ...prev]);
    const derived = deriveTransactionProvenance({
      transaction: newTx,
      registryLockfile,
      timestampUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    });
    setAuditEvents((prev) => [...derived.hostEffects, ...prev].slice(0, 50));
    setActiveTab('review');
  };

  const handleApprovePinUpdate = (params: {
    componentId: string;
    newArtifactUor: string;
    newConfigUor: string;
    approver: string;
  }) => {
    const timestampUtc = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    setRegistryLockfile((prev) => {
      const existing = prev.pins[params.componentId];
      if (!existing) return prev;
      return {
        ...prev,
        pins: {
          ...prev.pins,
          [params.componentId]: {
            ...existing,
            approvedArtifactUor: params.newArtifactUor,
            approvedConfigUor: params.newConfigUor,
            approver: params.approver,
            pinnedAtUtc: timestampUtc,
          },
        },
      };
    });
    setAuditEvents((prev) => [
      {
        id: `eff-pin-${Date.now()}`,
        timestampUtc,
        constructor: 'E1_RegistryPinLookup',
        componentId: params.componentId,
        transactionId: 'REGISTRY-GOV',
        verdict: 'VERIFIED',
        uorRef: params.newArtifactUor,
        reasonCode: 'REGISTRY_PIN_ROTATED',
        payloadRedaction: 'Withheld',
        latencyUs: 118,
      },
      ...prev,
    ]);
  };

  const handleResetWorkspace = () => {
    setRegistryLockfile(createInitialComputeRegistry());
    setTransactions(INITIAL_TRANSACTIONS);
    setAuditEvents(INITIAL_AUDIT_EVENTS);
    setWorkspaceSessionKey((k) => k + 1);
    setActiveTab('review');
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'review', label: 'Review Queue' },
    { id: 'registry', label: 'Registry' },
    { id: 'lab', label: 'UOR Lab' },
    { id: 'standard', label: 'Standard' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200/80 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('review');
            }}
            style={{ fontFamily: 'var(--font-display)' }}
            className="text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            VCBOM Provenance
          </a>

          {/* Zone 2: 4 concise single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'text-[#2563EB] border-[#2563EB] font-semibold'
                      : 'text-slate-600 border-transparent hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsNewModalOpen(true)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] rounded-xl hover:bg-[#1E293B] shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              New Transaction
            </button>
          </div>
        </div>

        {/* Mobile navigation row (< md) */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 border-b-2 ${
                  active
                    ? 'text-[#2563EB] border-[#2563EB] font-semibold'
                    : 'text-slate-600 border-transparent'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'review' && (
          <ProvenanceReviewWorkspace
            key={workspaceSessionKey}
            transactions={transactions}
            registryLockfile={registryLockfile}
            onUpdateTransaction={handleUpdateTransaction}
            onResetWorkspace={handleResetWorkspace}
            onNavigateToRegistry={() => setActiveTab('registry')}
          />
        )}
        {activeTab === 'registry' && (
          <ComputeRegistryView
            registryLockfile={registryLockfile}
            auditEvents={auditEvents}
            onApprovePinUpdate={handleApprovePinUpdate}
          />
        )}
        {activeTab === 'lab' && <UorDerivationLabView />}
        {activeTab === 'standard' && <InsurerEconomicsView />}
      </main>

      <footer className="bg-white border-t border-slate-200/80 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            VCBOM Provenance · Verified Compute Bill of Materials for Insurance Transaction Review
          </div>
          <div className="flex items-center gap-3">
            <span>UOR-ADDR Deterministic Hashing</span>
            <span aria-hidden="true">·</span>
            <span>Open-Commons WT-06 (Apache-2.0)</span>
          </div>
        </div>
      </footer>

      <NewTransactionModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onCreateTransaction={handleCreateTransaction}
      />
    </div>
  );
}
