import React, { useMemo, useState } from 'react';
import { Activity, Globe2, Lock, ShieldCheck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { VcbomRoiInputs, computeVcbomRoi } from '../lib/vcbomEngine';
import {
  computeClaimFlowSankeyData,
  computeMultiYearRoiSeries,
} from '../lib/vcbomVisualModel';
import { ClaimFlowSankeyChart } from './ClaimFlowSankeyChart';
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from './ui/chart';
import { NumberTicker } from './ui/magic-ui';

const ROI_CHART_CONFIG: ChartConfig = {
  baselineManualCostUsd: {
    label: 'Baseline Manual Audit & Risk',
    color: 'var(--chart-5)',
  },
  vcbomAutomatedCostUsd: {
    label: 'VCBOM Residual & Commons',
    color: 'var(--chart-4)',
  },
  annualNetSavingsUsd: {
    label: 'Annual Net Value Saved',
    color: 'var(--chart-1)',
  },
};

export const InsurerEconomicsView: React.FC = () => {
  const [inputs, setInputs] = useState<VcbomRoiInputs>({
    annualTransactions: 180000,
    externalComputeVendors: 14,
    avgAuditReviewCostUsd: 390,
    piiCustodyLiabilityPerRecordUsd: 165,
  });

  const roi = useMemo(() => computeVcbomRoi(inputs), [inputs]);
  const fiveYearSeries = useMemo(() => computeMultiYearRoiSeries(inputs), [inputs]);
  const sankeyData = useMemo(() => computeClaimFlowSankeyData(inputs), [inputs]);

  const fiveYearTotalSavings = fiveYearSeries[fiveYearSeries.length - 1]?.cumulativeSavingsUsd ?? 0;

  const pillars = [
    {
      index: '01.',
      title: 'Deterministic Provenance From Compute Bill of Materials',
      metric: 'UOR DAG + .vcbom-pins.json',
      icon: ShieldCheck,
      badgeClass: 'bg-[#2563EB]/10 text-[#2563EB]',
      body: 'Every automated underwriting, pricing, and claim payout transaction generates a VCBOM binding policy rules, ML models, third-party data feeds, and disbursement kernels. Reviewers re-derive the exact Root UOR Hash to verify what code and data actually executed.',
    },
    {
      index: '02.',
      title: 'Zero-PII Auditability for Reinsurers & State Examiners',
      metric: 'Redacted := Withheld (OB-01)',
      icon: Lock,
      badgeClass: 'bg-[#1F8A5B]/10 text-[#1F8A5B]',
      body: 'Traditional compliance warehouses copy sensitive medical, vehicle, and policyholder PII into audit logs. With UOR Hashes and closed HostEffect constructors, external auditors verify transaction lineage mathematically without ever holding regulated customer data.',
    },
    {
      index: '03.',
      title: 'Instant Detection of Silent Model & Deductible Drift',
      metric: 'Stage-0 + Fail-Closed Pins',
      icon: Activity,
      badgeClass: 'bg-[#D95D24]/10 text-[#D95D24]',
      body: 'If an external AI estimator pushes unapproved model weights or a vendor payload embeds invisible Unicode prompt smuggling, the VCBOM node hash diverges immediately from the carrier registry lockfile and blocks settlement before funds leave.',
    },
    {
      index: '04.',
      title: 'Open-Commons Standardization Across the Insurance Market',
      metric: 'WT-06 (MIT OR Apache-2.0)',
      icon: Globe2,
      badgeClass: 'bg-[#0F172A]/6 text-[#0F172A]',
      body: 'Anchored on open UOR Foundation primitives, in-toto VCBOM statements, and DSSE offline proofs, carriers, reinsurers, and regulators share a single vendor-neutral verification format rather than brittle proprietary audit exports.',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 mb-1.5">
          <span>VCBOM Standard Brief</span>
          <span aria-hidden="true">·</span>
          <span>UOR Foundation Open-Commons (WT-06)</span>
          <span aria-hidden="true">·</span>
          <span>Insurance Governance &amp; Economics</span>
        </div>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#0F172A]">
          Why Insurance Carriers Standardize on VCBOM &amp; UOR Hashes
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-3xl">
          How Verified Compute Bills of Materials transform transaction provenance review for SIU
          teams, treaty reinsurers, and insurance regulators.
        </p>
      </div>

      {/* 4 Strategic Value Pillars */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {pillars.map((p) => {
          const IconComponent = p.icon;
          return (
            <article
              key={p.index}
              className="bg-white border border-slate-200/85 rounded-2xl p-6 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${p.badgeClass}`}
                  >
                    <IconComponent className="w-4 h-4" />
                  </span>
                  <span className="font-mono text-xs text-[#2563EB] font-semibold">{p.index}</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200/80 text-[11px] font-mono text-slate-600">
                  {p.metric}
                </span>
              </div>
              <h2 className="text-lg font-bold text-[#0F172A] leading-snug">{p.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{p.body}</p>
            </article>
          );
        })}
      </section>

      {/* Interactive Provenance Audit ROI Simulator */}
      <section className="bg-white border border-slate-200/85 rounded-2xl p-6 lg:p-8 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] space-y-8">
        <div className="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#0F172A]">
              Carrier Provenance Audit &amp; Compliance Value Simulator
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Model annual SIU/reinsurance review labor savings, PII custody exposure avoided, and
              unpinned vendor compute risk reduction.
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-xs text-slate-500">5-Year Cumulative Net Value</div>
            <div className="text-lg font-bold font-mono tabular-nums text-[#1F8A5B]">
              <NumberTicker value={fiveYearTotalSavings} prefix="$" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700 mb-1.5">
                <label htmlFor="vcbom-tx-vol">Annual Automated Insurance Transactions</label>
                <span className="font-mono tabular-nums text-slate-900">
                  {inputs.annualTransactions.toLocaleString()}
                </span>
              </div>
              <input
                id="vcbom-tx-vol"
                type="range"
                min={20000}
                max={600000}
                step={10000}
                value={inputs.annualTransactions}
                onChange={(e) =>
                  setInputs({ ...inputs, annualTransactions: Number(e.target.value) })
                }
                className="w-full accent-[#2563EB]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700 mb-1.5">
                <label htmlFor="vcbom-vendors">External AI &amp; Data Feed Compute Vendors</label>
                <span className="font-mono tabular-nums text-slate-900">
                  {inputs.externalComputeVendors}
                </span>
              </div>
              <input
                id="vcbom-vendors"
                type="range"
                min={2}
                max={80}
                step={1}
                value={inputs.externalComputeVendors}
                onChange={(e) =>
                  setInputs({ ...inputs, externalComputeVendors: Number(e.target.value) })
                }
                className="w-full accent-[#2563EB]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700 mb-1.5">
                <label htmlFor="vcbom-audit-cost">Average Sampled Transaction Review Cost (USD)</label>
                <span className="font-mono tabular-nums text-slate-900">
                  ${inputs.avgAuditReviewCostUsd}
                </span>
              </div>
              <input
                id="vcbom-audit-cost"
                type="range"
                min={100}
                max={1200}
                step={10}
                value={inputs.avgAuditReviewCostUsd}
                onChange={(e) =>
                  setInputs({ ...inputs, avgAuditReviewCostUsd: Number(e.target.value) })
                }
                className="w-full accent-[#2563EB]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium text-slate-700 mb-1.5">
                <label htmlFor="vcbom-pii-cost">PII Custody Breach Benchmark / Record (USD)</label>
                <span className="font-mono tabular-nums text-slate-900">
                  ${inputs.piiCustodyLiabilityPerRecordUsd}
                </span>
              </div>
              <input
                id="vcbom-pii-cost"
                type="range"
                min={50}
                max={350}
                step={5}
                value={inputs.piiCustodyLiabilityPerRecordUsd}
                onChange={(e) =>
                  setInputs({
                    ...inputs,
                    piiCustodyLiabilityPerRecordUsd: Number(e.target.value),
                  })
                }
                className="w-full accent-[#2563EB]"
              />
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-slate-200/85">
              <div className="text-xs font-medium text-slate-500">
                Annual Review Labor Saved
              </div>
              <div
                data-testid="roi-audit-savings"
                className="mt-1.5 text-2xl font-bold text-[#0F172A]"
              >
                <NumberTicker value={roi.annualAuditSavingsUsd} prefix="$" />
              </div>
              <p className="mt-1 text-xs text-slate-600">
                76% faster SIU &amp; treaty review via bottom-up UOR Hash derivation
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-slate-200/85">
              <div className="text-xs font-medium text-slate-500">
                PII Custody Records Eliminated
              </div>
              <div className="mt-1.5 text-2xl font-bold text-[#0F172A]">
                <NumberTicker value={roi.piiExposureRecordsEliminated} />
              </div>
              <p className="mt-1 text-xs text-slate-600">
                ${roi.piiLiabilityAvoidedUsd.toLocaleString()} modeled custody liability avoided
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#F8FAFC] border border-slate-200/85">
              <div className="text-xs font-medium text-slate-500">
                Unpinned Compute Risk Mitigated
              </div>
              <div className="mt-1.5 text-2xl font-bold text-[#0F172A]">
                <NumberTicker value={roi.unpinnedComputeRiskMitigatedUsd} prefix="$" />
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Fail-closed .vcbom-pins.json enforcement across {inputs.externalComputeVendors}{' '}
                vendors
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-[#2563EB]/[0.06] border border-[#2563EB]/25">
              <div className="text-xs font-semibold text-[#2563EB]">
                Total Carrier Value &amp; Commons Backing
              </div>
              <div className="mt-1.5 text-2xl font-bold text-[#0F172A]">
                <NumberTicker value={roi.totalCarrierValueUsd} prefix="$" />
              </div>
              <p className="mt-1 text-xs text-slate-700 font-mono tabular-nums">
                Open-commons benchmark (4%): ${roi.suggestedCommonsBackingUsd.toLocaleString()}/yr
              </p>
            </div>
          </div>
        </div>

        {/* Visual Analytics Row: 5-Year Recharts Bar Comparison + Apache ECharts Sankey */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-slate-100">
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  5-Year Manual Audit Cost vs. VCBOM Automation
                </h3>
                <p className="text-xs text-slate-500">
                  Compounded 5% annual claims growth with residual VCBOM review &amp; commons cost
                </p>
              </div>
            </div>
            <ChartContainer config={ROI_CHART_CONFIG} className="w-full h-[290px]">
              <BarChart
                data={fiveYearSeries}
                margin={{ top: 12, right: 12, left: 4, bottom: 4 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="year" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                  tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      valueFormatter={(val) => `$${Number(val).toLocaleString()}`}
                    />
                  }
                />
                <Bar
                  dataKey="baselineManualCostUsd"
                  fill="var(--chart-5)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="vcbomAutomatedCostUsd"
                  fill="var(--chart-4)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="annualNetSavingsUsd"
                  fill="var(--chart-1)"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            </ChartContainer>
          </div>

          <div className="lg:col-span-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Annual Claim Flow Across 4 Compute Layers
                </h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {sankeyData.verifiedCount.toLocaleString()} verified ·{' '}
                  {sankeyData.blockedDriftCount.toLocaleString()} drift ·{' '}
                  {sankeyData.blockedTamperCount.toLocaleString()} Stage-0 tamper diverted
                </p>
              </div>
            </div>
            <ClaimFlowSankeyChart nodes={sankeyData.nodes} links={sankeyData.links} />
          </div>
        </div>
      </section>

      {/* Stakeholder Provenance Matrix */}
      <section className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/80">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Insurance Ecosystem Provenance Responsibilities
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-slate-600">
                <th className="py-3 px-6">Participant</th>
                <th className="py-3 px-4">VCBOM / UOR Artifact</th>
                <th className="py-3 px-6">Verification Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              <tr>
                <td className="py-3.5 px-6 font-semibold text-slate-900">
                  Claims &amp; Underwriting Ops
                </td>
                <td className="py-3.5 px-4 font-mono text-slate-700">
                  .vcbom-pins.json + Root UOR Hash
                </td>
                <td className="py-3.5 px-6 text-slate-600">
                  Every payout and binder is cryptographically bound to approved rulebooks and model
                  digests.
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-semibold text-slate-900">
                  SIU &amp; Internal Model Risk
                </td>
                <td className="py-3.5 px-4 font-mono text-slate-700">
                  Bottom-Up VCBOM DAG Re-Derivation
                </td>
                <td className="py-3.5 px-6 text-slate-600">
                  Pinpoints exact compute layer where artifact drift, config mutation, or Stage-0
                  tampering occurred.
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-semibold text-slate-900">
                  Treaty Reinsurers
                </td>
                <td className="py-3.5 px-4 font-mono text-slate-700">
                  vcbom-provenance/v1 + Withheld PII
                </td>
                <td className="py-3.5 px-6 text-slate-600">
                  Independently verifies ceded claims followed treaty underwriting rules without
                  ingesting PII.
                </td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-semibold text-slate-900">
                  State Insurance Regulators
                </td>
                <td className="py-3.5 px-4 font-mono text-slate-700">
                  DSSE v1.0 PAE + C2SP Merkle Proof
                </td>
                <td className="py-3.5 px-6 text-slate-600">
                  Runs 5-step offline market conduct audits proving non-discriminatory, pinned model
                  execution.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
