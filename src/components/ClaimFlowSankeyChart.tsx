import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import { SankeyLinkItem, SankeyNodeItem } from '../lib/vcbomVisualModel';

interface ClaimFlowSankeyChartProps {
  nodes: SankeyNodeItem[];
  links: SankeyLinkItem[];
}

const NODE_COLORS: Record<string, string> = {
  'Layer 0 · Policy Rules': '#0F172A',
  'Layer 1 · Evidence Ingest': '#2563EB',
  'Layer 2 · Model Compute': '#3B82F6',
  'Layer 3 · Settlement Kernel': '#1D4ED8',
  'Verified Auto-Settled': '#1F8A5B',
  'Blocked Drift (SIU)': '#D95D24',
  'Blocked Tamper (Stage-0)': '#B91C1C',
};

const SHORT_LABELS: Record<string, string> = {
  'Layer 0 · Policy Rules': 'L0 Policy',
  'Layer 1 · Evidence Ingest': 'L1 Evidence',
  'Layer 2 · Model Compute': 'L2 Model',
  'Layer 3 · Settlement Kernel': 'L3 Settlement',
  'Verified Auto-Settled': 'Verified Settled',
  'Blocked Drift (SIU)': 'Drift Blocked',
  'Blocked Tamper (Stage-0)': 'Stage-0 Tamper',
};

export const ClaimFlowSankeyChart: React.FC<ClaimFlowSankeyChartProps> = ({
  nodes,
  links,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const instance = echarts.init(el);
    chartRef.current = instance;

    const observer = new ResizeObserver(() => {
      instance.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = chartRef.current;
    if (!instance) return;

    const styledNodes = nodes.map((n) => {
      const isLayerNode = n.name.startsWith('Layer ');
      return {
        name: n.name,
        itemStyle: {
          color: NODE_COLORS[n.name] ?? '#475569',
          borderColor: '#FFFFFF',
          borderWidth: 1,
        },
        label: {
          position: isLayerNode ? 'top' : 'right',
          distance: isLayerNode ? 6 : 8,
          formatter: () => SHORT_LABELS[n.name] ?? n.name,
        },
      };
    });

    const styledLinks = links.map((l) => ({
      source: l.source,
      target: l.target,
      value: l.value,
      lineStyle: {
        color: l.target.includes('Tamper')
          ? '#B91C1C'
          : l.target.includes('Drift')
            ? '#D95D24'
            : l.target.includes('Verified')
              ? '#1F8A5B'
              : '#94A3B8',
        opacity: 0.35,
      },
    }));

    instance.setOption({
      animation: false,
      tooltip: {
        trigger: 'item',
        triggerOn: 'mousemove',
        backgroundColor: '#FFFFFF',
        borderColor: '#E2E8F0',
        borderWidth: 1,
        textStyle: {
          color: '#0F172A',
          fontSize: 12,
          fontFamily: 'Inter, sans-serif',
        },
        formatter: (params: unknown) => {
          const p = params as {
            dataType?: string;
            name?: string;
            value?: number;
            data?: { source?: string; target?: string; value?: number };
          };
          if (p.dataType === 'edge' && p.data) {
            return `<div style="font-weight:600">${p.data.source} → ${p.data.target}</div><div style="font-family:JetBrains Mono,monospace;margin-top:2px">${Number(p.data.value ?? 0).toLocaleString()} txns/yr</div>`;
          }
          return `<div style="font-weight:600">${p.name ?? ''}</div><div style="font-family:JetBrains Mono,monospace;margin-top:2px">${Number(p.value ?? 0).toLocaleString()} txns/yr</div>`;
        },
      },
      series: [
        {
          type: 'sankey',
          animation: false,
          left: 28,
          right: 120,
          top: 30,
          bottom: 20,
          nodeWidth: 14,
          nodeGap: 20,
          nodeAlign: 'justify',
          layoutIterations: 0,
          draggable: false,
          emphasis: {
            focus: 'adjacency',
          },
          label: {
            color: '#0F172A',
            fontSize: 11,
            fontWeight: 600,
            fontFamily: 'Inter, sans-serif',
          },
          data: styledNodes,
          links: styledLinks,
        },
      ],
    });
  }, [nodes, links]);

  return (
    <div
      ref={containerRef}
      data-testid="vcbom-sankey-chart"
      aria-label="Annual claim flow Sankey diagram across 4 compute layers"
      className="w-full h-[290px]"
    />
  );
};
