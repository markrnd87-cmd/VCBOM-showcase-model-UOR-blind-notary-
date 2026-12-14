import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Lock,
  Search,
  ShieldCheck,
  Workflow,
  XCircle,
} from 'lucide-react';
import {
  ColumnDef,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFns,
  flexRender,
  sortFns,
  stockFeatures,
  useTable,
} from '@tanstack/react-table';
import {
  AdmissionProfile,
  REFUSAL_PRECEDENCE,
  REFUSAL_REGISTERS,
  UnicodeRefusalReason,
  projectVcbomManifest,
} from '../lib/vcbomEngine';
import {
  GOLDEN_VCBOM_VECTORS,
  PlantedDefectItem,
  VCBOM_DEFECT_MATRIX,
} from '../data/vcbomPresets';
import { deriveLabPipelineStages } from '../lib/vcbomVisualModel';
import { AnimatedBeam } from './ui/magic-ui';

const matrixFeatures = {
  ...stockFeatures,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns,
  sortFns,
};

const defectColumnHelper = createColumnHelper<typeof matrixFeatures, PlantedDefectItem>();

const DEFECT_VECTOR_MAP: Record<string, string> = {
  'PD-01': 'vcbom_nfd_precedence',
  'PD-02': 'vcbom_nfd_precedence',
  'PD-03': 'vcbom_scotland_rgi',
  'PD-05': 'vcbom_permuted_dag',
};

export const UorDerivationLabView: React.FC = () => {
  const [selectedVectorId, setSelectedVectorId] = useState<string>(GOLDEN_VCBOM_VECTORS[0].id);
  const [profile, setProfile] = useState<AdmissionProfile>(GOLDEN_VCBOM_VECTORS[0].profile);
  const [rawPayload, setRawPayload] = useState<string>(GOLDEN_VCBOM_VECTORS[0].payload);
  const [defectSearch, setDefectSearch] = useState('');
  const [expandedDefects, setExpandedDefects] = useState<Record<string, boolean>>({
    'PD-01': true,
    'PD-02': true,
  });

  const projection = useMemo(
    () => projectVcbomManifest(rawPayload, profile),
    [rawPayload, profile]
  );

  const pipeline = useMemo(() => deriveLabPipelineStages(projection), [projection]);

  const handleLoadVector = (vectorId: string) => {
    const found = GOLDEN_VCBOM_VECTORS.find((v) => v.id === vectorId);
    if (!found) return;
    setSelectedVectorId(found.id);
    setProfile(found.profile);
    setRawPayload(found.payload);
  };

  const toggleDefectRow = (id: string) => {
    setExpandedDefects((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const defectColumns = useMemo<ColumnDef<typeof matrixFeatures, PlantedDefectItem, any>[]>(
    () => [
      defectColumnHelper.accessor('id', {
        id: 'id',
        header: 'Gate ID',
        cell: (info) => {
          const item = info.row.original;
          const isExpanded = Boolean(expandedDefects[item.id]);
          return (
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => toggleDefectRow(item.id)}
              className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900 hover:text-blue-700"
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
              )}
              {item.id}
            </button>
          );
        },
      }),
      defectColumnHelper.accessor('register', {
        id: 'register',
        header: 'Register',
        cell: (info) => (
          <span className="font-mono text-slate-600 whitespace-nowrap">{info.getValue()}</span>
        ),
      }),
      defectColumnHelper.accessor('mutation', {
        id: 'mutation',
        header: 'Planted Mutation',
        cell: (info) => <span className="text-slate-700">{info.getValue()}</span>,
      }),
      defectColumnHelper.accessor('expectedGate', {
        id: 'expectedGate',
        header: 'Expected Red Gate',
        cell: (info) => <span className="text-slate-700">{info.getValue()}</span>,
      }),
      defectColumnHelper.display({
        id: 'action',
        header: 'Action',
        cell: (info) => {
          const item = info.row.original;
          const vecId = DEFECT_VECTOR_MAP[item.id];
          const isExpanded = Boolean(expandedDefects[item.id]);
          return (
            <div className="flex items-center justify-end gap-2">
              {vecId && (
                <button
                  type="button"
                  onClick={() => handleLoadVector(vecId)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-[#2563EB] bg-[#2563EB]/10 border border-[#2563EB]/25 rounded-full hover:bg-[#2563EB]/15 whitespace-nowrap"
                >
                  Test Vector
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleDefectRow(item.id)}
                className="text-[11px] font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                {isExpanded ? 'Hide Impact' : 'Details'}
              </button>
            </div>
          );
        },
      }),
    ],
    [expandedDefects]
  );

  const defectTable = useTable(
    {
      features: matrixFeatures,
      data: VCBOM_DEFECT_MATRIX,
      columns: defectColumns,
      globalFilterFn: (row, _colId, filterValue) => {
        const q = String(filterValue ?? '').toLowerCase().trim();
        if (!q) return true;
        const d = row.original;
        return (
          d.id.toLowerCase().includes(q) ||
          d.register.toLowerCase().includes(q) ||
          d.mutation.toLowerCase().includes(q) ||
          d.expectedGate.toLowerCase().includes(q) ||
          d.insurerImpact.toLowerCase().includes(q)
        );
      },
      initialState: {
        globalFilter: '',
        sorting: [],
      },
    },
    (state) => ({
      globalFilter: state.globalFilter,
      sorting: state.sorting,
    })
  );

  const handleDefectSearchChange = (val: string) => {
    setDefectSearch(val);
    defectTable.setGlobalFilter(val);
  };

  const precedenceRows = Object.entries(REFUSAL_PRECEDENCE) as Array<
    [UnicodeRefusalReason, number]
  >;

  const defectRows = defectTable.getRowModel().rows;

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 mb-1.5">
          <span>Stage-0 Admission Gate</span>
          <span aria-hidden="true">·</span>
          <span>RFC 8785 JCS Canonicalization</span>
          <span aria-hidden="true">·</span>
          <span>Anti-Vacuity Defect Matrix</span>
        </div>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#0F172A]">
          UOR Hash Derivation &amp; Stage-0 Conformance Lab
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-3xl">
          Inspect how raw VCBOM JSON manifests pass Unicode 17.0.0 admission before RFC 8785 JCS
          canonicalization and deterministic 71-byte UOR Hash derivation.
        </p>
      </div>

      {/* AnimatedBeam Stage-0 -> JCS -> SHA-256 -> DSSE Pipeline Banner */}
      <section
        aria-label="Deterministic UOR derivation pipeline"
        className="bg-white border border-slate-200/85 rounded-2xl p-6 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
              <Workflow className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Fail-Closed Verification Pipeline
              </h2>
              <p className="text-xs text-slate-500">
                {pipeline.failedAtIndex !== null
                  ? `Pipeline halted fail-closed at ${pipeline.stages[pipeline.failedAtIndex].title} (${pipeline.stages[pipeline.failedAtIndex].badgeText})`
                  : 'All 4 deterministic derivation stages passed for active payload'}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200/80 font-mono text-xs text-slate-600 tabular-nums self-start sm:self-auto">
            Profile: {profile}
          </span>
        </div>

        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2">
          {pipeline.stages.map((st, idx) => {
            const isPass = st.status === 'pass';
            const isFail = st.status === 'fail';
            const cardClasses = isPass
              ? 'border-[#1F8A5B]/35 bg-[#1F8A5B]/[0.05]'
              : isFail
                ? 'border-[#B91C1C] bg-red-50/75 ring-2 ring-[#B91C1C]/15'
                : 'border-slate-200 bg-slate-100/80';

            return (
              <React.Fragment key={st.id}>
                <div
                  data-testid={`lab-stage-${st.id}`}
                  className={`flex-1 rounded-2xl border p-3.5 ${cardClasses}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-slate-500">{st.register}</span>
                    {isPass ? (
                      <CheckCircle2 className="w-4 h-4 text-[#1F8A5B] shrink-0" />
                    ) : isFail ? (
                      <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </div>
                  <div className="mt-1 text-xs font-bold text-[#0F172A]">{st.title}</div>
                  <div className="text-[11px] text-slate-600">{st.subtitle}</div>
                  <div
                    className={`mt-2 text-[11px] font-mono font-semibold truncate ${
                      isPass ? 'text-[#1F8A5B]' : isFail ? 'text-[#B91C1C]' : 'text-slate-500'
                    }`}
                  >
                    {st.badgeText}
                  </div>
                </div>

                {idx < pipeline.stages.length - 1 && (
                  <div className="hidden lg:flex items-center">
                    <AnimatedBeam status={st.status} />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </section>

      {/* Interactive UOR Hash Projector */}
      <section className="bg-white border border-slate-200/85 rounded-2xl p-6 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-[#0F172A]/6 text-[#0F172A] flex items-center justify-center shrink-0 mt-0.5">
              <FileCode2 className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Live VCBOM Stage-0 Gate &amp; JCS UOR Hash Projector
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Select a golden VCBOM vector or edit the JSON payload to test permutation invariance
                and refusal precedence
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setProfile('StrictV1')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                profile === 'StrictV1'
                  ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              StrictV1 (Default)
            </button>
            <button
              type="button"
              onClick={() => setProfile('RgiAwareV1')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                profile === 'RgiAwareV1'
                  ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              RgiAwareV1 (Opt-In)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {GOLDEN_VCBOM_VECTORS.map((vec) => (
            <button
              key={vec.id}
              type="button"
              onClick={() => handleLoadVector(vec.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-xl border ${
                selectedVectorId === vec.id
                  ? 'bg-[#2563EB]/10 border-[#2563EB] text-[#0F172A] font-semibold'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {vec.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-2">
            <label htmlFor="raw-vcbom-json" className="block text-xs font-medium text-slate-700">
              Raw VCBOM Manifest JSON
            </label>
            <textarea
              id="raw-vcbom-json"
              rows={13}
              value={rawPayload}
              onChange={(e) => setRawPayload(e.target.value)}
              className="w-full p-3.5 text-xs font-mono bg-[#F8FAFC] border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div
              className={`p-4 rounded-2xl border ${
                projection.ok
                  ? 'bg-[#1F8A5B]/[0.06] border-[#1F8A5B]/25'
                  : 'bg-red-50 border-red-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {projection.ok ? (
                  <CheckCircle2 className="w-5 h-5 text-[#1F8A5B] shrink-0" />
                ) : (
                  <XCircle className="w-5 h-5 text-[#B91C1C] shrink-0" />
                )}
                <span
                  className={`text-sm font-bold ${
                    projection.ok ? 'text-[#1F8A5B]' : 'text-[#B91C1C]'
                  }`}
                >
                  {projection.ok
                    ? 'ADMITTED & DERIVED (71-Byte UOR Manifest Hash)'
                    : `REFUSED FAIL-CLOSED: ${projection.errorCode}`}
                </span>
              </div>

              {!projection.admission.admitted && (
                <div className="mt-2 text-xs text-red-800 space-y-1">
                  <div>
                    Winning Refusal Reason: <strong>{projection.admission.reason}</strong> (Rank{' '}
                    {projection.admission.rank} · {projection.admission.register})
                  </div>
                  <div>
                    All Violated Predicates: {projection.admission.violations.join(', ')}
                  </div>
                </div>
              )}

              {projection.ok && projection.uorHash && (
                <div className="mt-3 space-y-2 text-xs">
                  <div>
                    <span className="text-[#1F8A5B] font-medium">Derived VCBOM UOR Hash:</span>
                    <div className="font-mono text-[#0F172A] break-all mt-0.5 tabular-nums">
                      {projection.uorHash}
                    </div>
                  </div>
                  <div className="text-slate-700">
                    UTF-8 Sorted BOM Nodes (NR-03):{' '}
                    <span className="font-mono text-[#0F172A]">
                      {projection.sortedNodeIds.join(' -> ')}
                    </span>
                  </div>
                  <div className="text-slate-700 font-mono tabular-nums">
                    Canonical RFC 8785 JCS Size: {projection.jcsBytesLength} bytes
                  </div>
                </div>
              )}
            </div>

            {projection.jcsString && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700">
                  Stage-2 Canonical RFC 8785 JCS Output
                </div>
                <pre className="p-3.5 text-xs font-mono bg-[#0F172A] text-slate-100 rounded-xl overflow-y-auto max-h-48 whitespace-pre-wrap break-all">
                  {projection.jcsString}
                </pre>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Refusal Precedence Table */}
      <section className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/80">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Total Deterministic Refusal Precedence (UR-08)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Lowest rank always wins when an adversarial BOM node triggers multiple Unicode
            violations simultaneously
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-6">Rank</th>
                <th className="py-2.5 px-4">Constructor</th>
                <th className="py-2.5 px-4">Register</th>
                <th className="py-2.5 px-6">Active on Current Payload</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {precedenceRows.map(([reason, rank]) => {
                const triggered = projection.admission.violations.includes(reason);
                const isWinner = projection.admission.reason === reason;
                return (
                  <tr key={reason} className={isWinner ? 'bg-red-50/70' : ''}>
                    <td className="py-2.5 px-6 font-mono tabular-nums text-slate-700">{rank}</td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                      {reason}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">
                      {REFUSAL_REGISTERS[reason]}
                    </td>
                    <td className="py-2.5 px-6">
                      {isWinner ? (
                        <span className="font-semibold text-red-700">Winning Refusal</span>
                      ) : triggered ? (
                        <span className="text-amber-700">Detected (Secondary)</span>
                      ) : (
                        <span className="text-slate-400">Clear</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* PD-01..PD-08 Defect Matrix (TanStack Table with collapsible rows) */}
      <section className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-[#1F8A5B]/10 text-[#1F8A5B] flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                VCBOM Anti-Vacuity Conformance Matrix (PD-01..PD-08)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mandatory red-gate checks required before certifying compute pipelines for insurance
                transaction review
              </p>
            </div>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Filter conformance defects"
              placeholder="Search PD-01..PD-08..."
              value={defectSearch}
              onChange={(e) => handleDefectSearchChange(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {defectRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">
                No conformance matrix gates match your search.
              </p>
              <button
                type="button"
                onClick={() => handleDefectSearchChange('')}
                className="text-xs font-semibold text-[#2563EB] hover:underline"
              >
                Reset Search
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                {defectTable.getHeaderGroups().map((hg) => (
                  <tr
                    key={hg.id}
                    className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-semibold text-slate-600"
                  >
                    {hg.headers.map((header, idx) => {
                      const canSort = header.column.getCanSort();
                      const isLast = idx === hg.headers.length - 1;
                      return (
                        <th
                          key={header.id}
                          className={`py-3 ${idx === 0 ? 'pl-6 pr-4' : isLast ? 'pl-4 pr-6 text-right' : 'px-4'}`}
                        >
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <ArrowUpDown className="w-3 h-3 text-slate-400" />
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {defectRows.map((row) => {
                  const item = row.original;
                  const isExpanded = Boolean(expandedDefects[item.id]);
                  return (
                    <React.Fragment key={row.id}>
                      <tr className="hover:bg-slate-50/70 align-top">
                        {row.getVisibleCells().map((cell, idx) => {
                          const isLast = idx === row.getVisibleCells().length - 1;
                          return (
                            <td
                              key={cell.id}
                              className={`py-3.5 ${idx === 0 ? 'pl-6 pr-4 whitespace-nowrap' : isLast ? 'pl-4 pr-6' : 'px-4'}`}
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          );
                        })}
                      </tr>
                      {isExpanded && (
                        <tr className="bg-blue-50/40">
                          <td colSpan={5} className="px-6 py-3 text-xs text-slate-700">
                            <span className="font-semibold text-blue-900">
                              Insurer Review Impact:{' '}
                            </span>
                            {item.insurerImpact}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
