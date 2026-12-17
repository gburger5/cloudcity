import React from 'react';
import {
  Activity,
  ArrowLeft,
  DollarSign,
  Download,
  Flame,
  Gauge,
  Pause,
  Play,
  Upload,
} from 'lucide-react';
import type { Blueprint, SimMetrics } from '../types/city';

interface TopHudProps {
  blueprints: Blueprint[];
  activeBlueprintId: string;
  activeBlueprintName: string;
  metrics: SimMetrics;
  isPlaying: boolean;
  onBackToStudio: () => void;
  onSelectBlueprint: (id: string) => void;
  onTogglePlay: () => void;
  onOpenImport: () => void;
  onOpenExport: () => void;
}

function fmtUsd(val: number): string {
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${Math.round(val)}`;
}

export const TopHud: React.FC<TopHudProps> = ({
  blueprints,
  activeBlueprintId,
  activeBlueprintName,
  metrics,
  isPlaying,
  onBackToStudio,
  onSelectBlueprint,
  onTogglePlay,
  onOpenImport,
  onOpenExport,
}) => {
  const errPct = Math.round(Math.max(metrics.throttleRate, metrics.errorRate) * 100);

  return (
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-2.5 px-4 py-3.5">
      {/* Left: Brand Pill + Studio Return + Blueprint Selector (VeloHub style) */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        <button
          onClick={onBackToStudio}
          className="flex items-center gap-2 rounded-xl bg-[#5B6CFF] px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-[#5B6CFF]/25 transition hover:bg-[#4b5cf0]"
          title="Back to Drag-and-Drop Studio"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          CloudCity
        </button>

        <div className="glass-card flex items-center gap-1.5 rounded-xl p-1">
          <select
            value={activeBlueprintId}
            onChange={(e) => onSelectBlueprint(e.target.value)}
            className="cursor-pointer rounded-lg bg-transparent px-2.5 py-1 text-xs font-semibold text-slate-800 outline-none hover:bg-slate-900/5"
            aria-label="Select AWS blueprint"
          >
            {blueprints.map((bp) => (
              <option key={bp.id} value={bp.id}>
                {bp.name}
              </option>
            ))}
            {!blueprints.some((b) => b.id === activeBlueprintId) && (
              <option value={activeBlueprintId}>{activeBlueprintName}</option>
            )}
          </select>

          <button
            onClick={onTogglePlay}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              isPlaying
                ? 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25'
                : 'bg-amber-500/15 text-amber-700 hover:bg-amber-500/25'
            }`}
          >
            {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {isPlaying ? 'Live' : 'Paused'}
          </button>
        </div>
      </div>

      {/* Center: Discrete Floating Frosted KPI Chips (VeloHub Dribbble pattern) */}
      <div className="pointer-events-auto flex items-center gap-2">
        <div className="glass-card flex items-center gap-2.5 rounded-xl px-3.5 py-2">
          <Activity
            className={`h-4 w-4 ${
              metrics.healthScore >= 85
                ? 'text-emerald-500'
                : metrics.healthScore >= 60
                  ? 'text-amber-500'
                  : 'text-rose-500'
            }`}
          />
          <div className="leading-tight">
            <div className="text-[10px] font-medium text-slate-500">System Health</div>
            <div className="font-mono text-sm font-bold tracking-tight tabular-nums text-slate-900">
              {metrics.healthScore}%
            </div>
          </div>
        </div>

        <div className="glass-card flex items-center gap-2.5 rounded-xl px-3.5 py-2">
          <Gauge className="h-4 w-4 text-[#5B6CFF]" />
          <div className="leading-tight">
            <div className="text-[10px] font-medium text-slate-500">Throughput / P95</div>
            <div className="font-mono text-sm font-bold tracking-tight tabular-nums text-slate-900">
              {metrics.totalRps} <span className="text-[11px] font-normal text-slate-400">rps</span>
              <span className="mx-1 text-slate-300">·</span>
              <span className={metrics.p95LatencyMs > 1800 ? 'text-rose-600' : 'text-slate-900'}>
                {metrics.p95LatencyMs}ms
              </span>
            </div>
          </div>
        </div>

        <div className="glass-card flex items-center gap-2.5 rounded-xl px-3.5 py-2">
          <Flame className={`h-4 w-4 ${errPct > 5 ? 'text-rose-500' : 'text-slate-400'}`} />
          <div className="leading-tight">
            <div className="text-[10px] font-medium text-slate-500">429 / Errors</div>
            <div
              className={`font-mono text-sm font-bold tracking-tight tabular-nums ${
                errPct > 5 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {errPct}%
            </div>
          </div>
        </div>

        <div className="glass-card flex items-center gap-2.5 rounded-xl px-3.5 py-2">
          <DollarSign className="h-4 w-4 text-amber-500" />
          <div className="leading-tight">
            <div className="text-[10px] font-medium text-slate-500">Est. AWS / Mo</div>
            <div className="font-mono text-sm font-bold tracking-tight tabular-nums text-slate-900">
              {fmtUsd(metrics.totalMonthlyCost)}
              {metrics.monthlySavings > 100 && (
                <span className="ml-1.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                  -{fmtUsd(metrics.monthlySavings)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right: Clean Floating Action Pills */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        <button
          onClick={onOpenImport}
          className="glass-card flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-white"
        >
          <Upload className="h-3.5 w-3.5 text-[#5B6CFF]" />
          Import IaC
        </button>
        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-slate-900/15 transition hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          Export
        </button>
      </div>
    </header>
  );
};
