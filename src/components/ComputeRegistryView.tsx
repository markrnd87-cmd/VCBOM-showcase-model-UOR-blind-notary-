import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  Lock,
  PieChart as PieChartIcon,
  Search,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts';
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
  ComputePinRecord,
  ComputeRegistryLockfile,
  HostEffectEvent,
  ProvenanceVerdict,
  sha256Hex,
} from '../lib/vcbomEngine';
import { computeLatencyTrendSeries, formatShortUor } from '../lib/vcbomVisualModel';
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from './ui/chart';

interface ComputeRegistryViewProps {
  registryLockfile: ComputeRegistryLockfile;
  auditEvents: HostEffectEvent[];
  onApprovePinUpdate: (params: {
    componentId: string;
    newArtifactUor: string;
    newConfigUor: string;
    approver: string;
  }) => void;
}

const VERDICT_CHART_CONFIG: ChartConfig = {
  VERIFIED: { label: 'Verified', color: 'var(--chart-1)' },
  BLOCKED_DRIFT: { label: 'Blocked Drift', color: 'var(--chart-2)' },
  BLOCKED_TAMPER: { label: 'Blocked Tamper', color: 'var(--chart-3)' },
  latencyUs: { label: 'Gate Latency (µs)', color: 'var(--chart-4)' },
  runningP95Us: { label: 'Running p95 (µs)', color: 'var(--chart-5)' },
};

const pinsFeatures = {
  ...stockFeatures,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns,
  sortFns,
};

const pinColumnHelper = createColumnHelper<typeof pinsFeatures, ComputePinRecord>();

export const ComputeRegistryView: React.FC<ComputeRegistryViewProps> = ({
  registryLockfile,
  auditEvents,
  onApprovePinUpdate,
}) => {
  const [verdictFilter, setVerdictFilter] = useState<'ALL' | ProvenanceVerdict>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [hoveredSegment, setHoveredSegment] = useState<ProvenanceVerdict | null>(null);

  // Pins table search, runtime filter & copy state
  const [pinSearch, setPinSearch] = useState('');
  const [runtimeFilter, setRuntimeFilter] = useState<string>('ALL');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const componentIds = Object.keys(registryLockfile.pins);
  const [selectedComponentId, setSelectedComponentId] = useState<string>(componentIds[0] ?? '');
  const [approverInput, setApproverInput] = useState('actuarial-board@meridian-insure.example');
  const [releaseLabel, setReleaseLabel] = useState('2026-Q4 audited weights & excess schedule');
  const [pinTargetType, setPinTargetType] = useState<'artifact' | 'config'>('artifact');
  const [pinMessage, setPinMessage] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  const sliCounts = useMemo(() => {
    const counts = { VERIFIED: 0, BLOCKED_DRIFT: 0, BLOCKED_TAMPER: 0 };
    for (const ev of auditEvents) {
      counts[ev.verdict] += 1;
    }
    return counts;
  }, [auditEvents]);

  const totalEvents = auditEvents.length;
  const p95LatencyUs = useMemo(() => {
    if (auditEvents.length === 0) return 0;
    const sorted = [...auditEvents].map((e) => e.latencyUs).sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    return sorted[idx];
  }, [auditEvents]);

  const pieData = useMemo(
    () => [
      { key: 'VERIFIED' as const, name: 'Verified', value: sliCounts.VERIFIED, fill: 'var(--chart-1)' },
      {
        key: 'BLOCKED_DRIFT' as const,
        name: 'Blocked Drift',
        value: sliCounts.BLOCKED_DRIFT,
        fill: 'var(--chart-2)',
      },
      {
        key: 'BLOCKED_TAMPER' as const,
        name: 'Blocked Tamper',
        value: sliCounts.BLOCKED_TAMPER,
        fill: 'var(--chart-3)',
      },
    ],
    [sliCounts]
  );

  const latencySeries = useMemo(() => computeLatencyTrendSeries(auditEvents), [auditEvents]);

  const handleCopyHash = (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1400);
  };

  const pinsData = useMemo(() => {
    const all = Object.values(registryLockfile.pins);
    if (runtimeFilter === 'ALL') return all;
    return all.filter((p) => p.runtimeProfile.toLowerCase().includes(runtimeFilter.toLowerCase()));
  }, [registryLockfile.pins, runtimeFilter]);

  const pinColumns = useMemo<ColumnDef<typeof pinsFeatures, ComputePinRecord, any>[]>(
    () => [
      pinColumnHelper.accessor('componentName', {
        id: 'componentName',
        header: 'Component & Supplier',
        cell: (info) => {
          const pin = info.row.original;
          return (
            <div className="max-w-[270px]">
              <div className="font-semibold text-slate-900 leading-snug">{pin.componentName}</div>
              <div
                title={`${pin.componentId} · ${pin.supplier}`}
                className="text-slate-500 font-mono text-[11px] mt-0.5 truncate"
              >
                {pin.componentId} · {pin.supplier}
              </div>
            </div>
          );
        },
      }),
      pinColumnHelper.accessor('runtimeProfile', {
        id: 'runtimeProfile',
        header: 'Runtime Profile',
        cell: (info) => (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200/80 font-mono text-[11px] text-slate-700 whitespace-nowrap">
            {info.getValue()}
          </span>
        ),
      }),
      pinColumnHelper.accessor('approvedArtifactUor', {
        id: 'approvedArtifactUor',
        header: 'Approved Artifact UOR',
        cell: (info) => {
          const val = info.getValue();
          const key = `art-${info.row.original.componentId}`;
          const isCopied = copiedKey === key;
          return (
            <div className="flex items-center gap-1.5 font-mono text-slate-800 tabular-nums">
              <span title={val} className="truncate max-w-[136px]">
                {formatShortUor(val, 11, 5)}
              </span>
              <button
                type="button"
                aria-label={`Copy artifact UOR for ${info.row.original.componentName}`}
                onClick={() => handleCopyHash(key, val)}
                className="p-1 rounded hover:bg-slate-200/70 text-slate-500 hover:text-slate-900 transition-colors shrink-0"
              >
                {isCopied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          );
        },
      }),
      pinColumnHelper.accessor('approvedConfigUor', {
        id: 'approvedConfigUor',
        header: 'Approved Config UOR',
        cell: (info) => {
          const val = info.getValue();
          const key = `cfg-${info.row.original.componentId}`;
          const isCopied = copiedKey === key;
          return (
            <div className="flex items-center gap-1.5 font-mono text-slate-700 tabular-nums">
              <span title={val} className="truncate max-w-[136px]">
                {formatShortUor(val, 11, 5)}
              </span>
              <button
                type="button"
                aria-label={`Copy config UOR for ${info.row.original.componentName}`}
                onClick={() => handleCopyHash(key, val)}
                className="p-1 rounded hover:bg-slate-200/70 text-slate-500 hover:text-slate-900 transition-colors shrink-0"
              >
                {isCopied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          );
        },
      }),
      pinColumnHelper.accessor('approver', {
        id: 'approver',
        header: 'Approver',
        cell: (info) => (
          <div
            title={info.getValue()}
            className="text-right text-slate-600 whitespace-nowrap font-mono text-[11px] truncate max-w-[195px] ml-auto"
          >
            {info.getValue()}
          </div>
        ),
      }),
    ],
    [copiedKey]
  );

  const pinsTable = useTable(
    {
      features: pinsFeatures,
      data: pinsData,
      columns: pinColumns,
      globalFilterFn: (row, _colId, filterValue) => {
        const q = String(filterValue ?? '').toLowerCase().trim();
        if (!q) return true;
        const p = row.original;
        return (
          p.componentName.toLowerCase().includes(q) ||
          p.componentId.toLowerCase().includes(q) ||
          p.supplier.toLowerCase().includes(q) ||
          p.runtimeProfile.toLowerCase().includes(q) ||
          p.approvedArtifactUor.toLowerCase().includes(q) ||
          p.approvedConfigUor.toLowerCase().includes(q) ||
          p.approver.toLowerCase().includes(q)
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

  const handlePinSearchChange = (val: string) => {
    setPinSearch(val);
    pinsTable.setGlobalFilter(val);
  };

  const filteredEvents = useMemo(() => {
    return auditEvents.filter((ev) => {
      if (verdictFilter !== 'ALL' && ev.verdict !== verdictFilter) return false;
      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      return (
        ev.transactionId.toLowerCase().includes(q) ||
        ev.componentId.toLowerCase().includes(q) ||
        ev.reasonCode.toLowerCase().includes(q) ||
        ev.uorRef.toLowerCase().includes(q) ||
        ev.constructor.toLowerCase().includes(q)
      );
    });
  }, [auditEvents, verdictFilter, searchTerm]);

  const handleApproveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!approverInput.trim() || !approverInput.includes('@')) {
      setPinError('Mandatory approver email identity required (NR-11).');
      setPinMessage(null);
      return;
    }
    if (!releaseLabel.trim()) {
      setPinError('Provide a release or actuarial filing identifier.');
      setPinMessage(null);
      return;
    }
    const current = registryLockfile.pins[selectedComponentId];
    if (!current) return;

    setPinError(null);
    const derivedDigest = `sha256:${sha256Hex(`${selectedComponentId}:${releaseLabel}:${Date.now()}`)}`;

    onApprovePinUpdate({
      componentId: selectedComponentId,
      newArtifactUor: pinTargetType === 'artifact' ? derivedDigest : current.approvedArtifactUor,
      newConfigUor: pinTargetType === 'config' ? derivedDigest : current.approvedConfigUor,
      approver: approverInput.trim(),
    });
    setPinMessage(
      `Updated ${pinTargetType} UOR pin for ${selectedComponentId} (approved by ${approverInput.trim()}).`
    );
  };

  const legendItems: Array<{
    key: ProvenanceVerdict;
    label: string;
    count: number;
  }> = [
    { key: 'VERIFIED', label: 'Verified', count: sliCounts.VERIFIED },
    { key: 'BLOCKED_DRIFT', label: 'Blocked Drift', count: sliCounts.BLOCKED_DRIFT },
    { key: 'BLOCKED_TAMPER', label: 'Blocked Tamper', count: sliCounts.BLOCKED_TAMPER },
  ];

  const pinRows = pinsTable.getRowModel().rows;

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 mb-1.5">
          <span>Approved Compute Registry (.vcbom-pins.json)</span>
          <span aria-hidden="true">·</span>
          <span>Actuarial &amp; Model Governance</span>
          <span aria-hidden="true">·</span>
          <span>Redacted := Withheld (OB-01)</span>
        </div>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#0F172A]">
          Compute Registry &amp; Blind Provenance Telemetry
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-3xl">
          Every actuarial rulebook, ML estimator, weather oracle, and settlement kernel participating
          in an insurance transaction must match a signed 71-byte UOR Hash in the carrier&apos;s
          registry lockfile.
        </p>
      </div>

      {/* Top Row: Recharts Verdict Donut + Latency Sparkline | Pin Approval Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white border border-slate-200/85 rounded-2xl p-6 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                <PieChartIcon className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Provenance Verdict Distribution (OB-08)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verified derivations, unpinned compute drift, and Stage-0 refusals
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-xs text-slate-500">p95 Gate Latency</div>
              <div className="text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                {p95LatencyUs} µs
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6">
            <div className="relative w-44 h-44 shrink-0">
              <ChartContainer config={VERDICT_CHART_CONFIG} className="w-full h-full">
                <PieChart>
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        valueFormatter={(val) => `${val} events`}
                      />
                    }
                  />
                  <Pie
                    data={pieData.filter((d) => d.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={74}
                    paddingAngle={2}
                    strokeWidth={1}
                    stroke="#ffffff"
                    isAnimationActive={false}
                    onMouseEnter={(_, idx) => {
                      const active = pieData.filter((d) => d.value > 0)[idx];
                      if (active) setHoveredSegment(active.key);
                    }}
                    onMouseLeave={() => setHoveredSegment(null)}
                  >
                    {pieData
                      .filter((d) => d.value > 0)
                      .map((entry) => (
                        <Cell key={entry.key} fill={entry.fill} />
                      ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {hoveredSegment ? sliCounts[hoveredSegment] : totalEvents}
                </span>
                <span className="text-[11px] text-slate-500">
                  {hoveredSegment ? hoveredSegment.replace('BLOCKED_', '') : 'Audit Events'}
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2.5">
              {legendItems.map((seg) => {
                const pct = totalEvents > 0 ? Math.round((seg.count / totalEvents) * 100) : 0;
                return (
                  <div
                    key={seg.key}
                    onMouseEnter={() => setHoveredSegment(seg.key)}
                    onMouseLeave={() => setHoveredSegment(null)}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-100 hover:border-slate-200 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      {seg.key === 'VERIFIED' && (
                        <CheckCircle2 className="w-4 h-4 text-[#1F8A5B] shrink-0" />
                      )}
                      {seg.key === 'BLOCKED_DRIFT' && (
                        <AlertTriangle className="w-4 h-4 text-[#D95D24] shrink-0" />
                      )}
                      {seg.key === 'BLOCKED_TAMPER' && (
                        <ShieldAlert className="w-4 h-4 text-[#B91C1C] shrink-0" />
                      )}
                      <span className="text-xs font-medium text-slate-700">{seg.label}</span>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-[#0F172A]">
                      <span className="font-semibold">{seg.count}</span>{' '}
                      <span className="text-slate-500">({pct}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* p95 Gate Latency Area Sparkline */}
          <div className="border-t border-slate-100 pt-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">
                Gate Verification Latency Trend (µs)
              </span>
              <span className="font-mono text-slate-500 tabular-nums">
                Latest {latencySeries.length} HostEffects
              </span>
            </div>
            <ChartContainer config={VERDICT_CHART_CONFIG} className="w-full h-28">
              <AreaChart data={latencySeries} margin={{ top: 6, right: 8, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="gateLatencyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-4)" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="var(--chart-4)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={false} axisLine={false} tickLine={false} height={8} />
                <YAxis
                  tick={{ fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      valueFormatter={(val) => `${val} µs`}
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="latencyUs"
                  stroke="var(--chart-4)"
                  strokeWidth={2}
                  fill="url(#gateLatencyFill)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ChartContainer>
          </div>
        </section>

        {/* Pin Rotation / Governance Approval */}
        <section className="lg:col-span-6 bg-white border border-slate-200/85 rounded-2xl p-6 shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-xl bg-[#0F172A]/6 text-[#0F172A] flex items-center justify-center shrink-0 mt-0.5">
                <KeyRound className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Approve Compute Artifact or Config Pin (NR-11)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Every compute update requires explicit actuarial or model-risk sign-off
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleApproveSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="registry-component-select"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Target Compute Component
                </label>
                <select
                  id="registry-component-select"
                  value={selectedComponentId}
                  onChange={(e) => setSelectedComponentId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  {componentIds.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="registry-pin-type"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Pin Layer
                </label>
                <select
                  id="registry-pin-type"
                  value={pinTargetType}
                  onChange={(e) => setPinTargetType(e.target.value as 'artifact' | 'config')}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                >
                  <option value="artifact">Artifact UOR</option>
                  <option value="config">Policy Config UOR</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="registry-approver"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Approver Identity
                </label>
                <input
                  id="registry-approver"
                  type="email"
                  value={approverInput}
                  onChange={(e) => setApproverInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
              <div>
                <label
                  htmlFor="registry-release-note"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Release / Filing Reference
                </label>
                <input
                  id="registry-release-note"
                  type="text"
                  value={releaseLabel}
                  onChange={(e) => setReleaseLabel(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
            </div>

            {pinError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                {pinError}
              </div>
            )}
            {pinMessage && (
              <div className="p-3 rounded-xl bg-[#1F8A5B]/10 border border-[#1F8A5B]/25 text-xs text-[#1F8A5B]">
                {pinMessage}
              </div>
            )}

            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-xl shadow-xs transition-colors whitespace-nowrap"
            >
              Sign &amp; Rotate Registry Pin
            </button>
          </form>
        </section>
      </div>

      {/* Registry Lockfile TanStack Table */}
      <section className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_1px_3px_0_rgba(15,23,42,0.05),0_1px_2px_-1px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
              <Database className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Active .vcbom-pins.json Approved Compute Registry
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {pinRows.length} of {componentIds.length} compute components shown · click headers to
                sort
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search approved compute pins"
                placeholder="Search artifactUor, configUor, supplier..."
                value={pinSearch}
                onChange={(e) => handlePinSearchChange(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl w-64 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'WasmEdge', label: 'WasmEdge' },
                  { id: 'SGX', label: 'SGX' },
                  { id: 'ONNX', label: 'ONNX' },
                  { id: 'gVisor', label: 'gVisor' },
                ] as const
              ).map((rt) => (
                <button
                  key={rt.id}
                  type="button"
                  onClick={() => setRuntimeFilter(rt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    runtimeFilter === rt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {rt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {pinRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">
                No compute pins match the active search or runtime filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  handlePinSearchChange('');
                  setRuntimeFilter('ALL');
                }}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                Reset Registry Filters
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                {pinsTable.getHeaderGroups().map((hg) => (
                  <tr
                    key={hg.id}
                    className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600"
                  >
                    {hg.headers.map((header, idx) => {
                      const canSort = header.column.getCanSort();
                      const isLast = idx === hg.headers.length - 1;
                      return (
                        <th
                          key={header.id}
                          className={`py-3 ${idx === 0 ? 'pl-5 pr-3' : isLast ? 'pl-3 pr-5 text-right' : 'px-3'}`}
                        >
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className={`inline-flex items-center gap-1 hover:text-slate-900 transition-colors ${
                                isLast ? 'ml-auto' : ''
                              }`}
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
                {pinRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    {row.getVisibleCells().map((cell, idx) => {
                      const isLast = idx === row.getVisibleCells().length - 1;
                      return (
                        <td
                          key={cell.id}
                          className={`py-3.5 ${idx === 0 ? 'pl-5 pr-3' : isLast ? 'pl-3 pr-5' : 'px-3'}`}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Blind Provenance Audit Stream (Monochrome Terminal Log Viewer) */}
      <section className="bg-[#0F172A] text-slate-100 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 bg-slate-900/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-8 h-8 rounded-xl bg-white/10 text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              <Terminal className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-white">
                Blind Provenance Audit Stream (EF-01..EF-07)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Zero policyholder names, claim narratives, or medical codes enter provenance logs
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Filter provenance audit events"
                placeholder="Search TXN, component, UOR..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-900 text-slate-100 placeholder:text-slate-500 border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
              {(['ALL', 'VERIFIED', 'BLOCKED_DRIFT', 'BLOCKED_TAMPER'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setVerdictFilter(tab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    verdictFilter === tab
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab.replace('BLOCKED_', '')}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          {filteredEvents.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-300">
                No provenance audit events match your filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setVerdictFilter('ALL');
                  setSearchTerm('');
                }}
                className="text-xs font-semibold text-blue-400 hover:underline"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 font-mono text-xs">
              {filteredEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="px-6 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 hover:bg-slate-900/60 transition-colors"
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                    <span className="text-slate-500 tabular-nums shrink-0">
                      {ev.timestampUtc.replace('T', ' ').replace('Z', 'Z')}
                    </span>
                    <span className="font-semibold text-slate-100 shrink-0">
                      {ev.transactionId}
                    </span>
                    <span className="text-slate-400 shrink-0">{ev.constructor}</span>
                    <span
                      className={`font-semibold shrink-0 ${
                        ev.verdict === 'VERIFIED'
                          ? 'text-emerald-400'
                          : ev.verdict === 'BLOCKED_DRIFT'
                            ? 'text-amber-400'
                            : 'text-red-400'
                      }`}
                    >
                      [{ev.verdict}]
                    </span>
                    <span className="text-slate-300 shrink-0">{ev.reasonCode}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 text-[11px]">
                      <Lock className="w-3 h-3 text-slate-400" />
                      {ev.payloadRedaction}
                    </span>
                    <span
                      title={ev.uorRef}
                      className="text-slate-400 tabular-nums truncate max-w-[170px]"
                    >
                      {formatShortUor(ev.uorRef, 13, 5)}
                    </span>
                    <span className="text-slate-300 tabular-nums w-14 text-right">
                      {ev.latencyUs} µs
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
