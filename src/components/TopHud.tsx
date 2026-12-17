import React from 'react';
import {
  ArrowLeft,
  Download,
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
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-2 px-4 py-3">
      {/* Left: Studio Return + Blueprint Selector */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-[#0c0c0e]/90 p-1 shadow-xl backdrop-blur-md">
        <button
          onClick={onBackToStudio}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Studio
        </button>

        <div className="h-4 w-px bg-white/10" />

        <select
          value={activeBlueprintId}
          onChange={(e) => onSelectBlueprint(e.target.value)}
          className="cursor-pointer rounded-lg bg-transparent px-2 py-1.5 text-xs font-medium text-zinc-100 outline-none hover:bg-white/5"
          aria-label="Select AWS blueprint"
        >
          {blueprints.map((bp) => (
            <option key={bp.id} value={bp.id} className="bg-zinc-900 text-zinc-100">
              {bp.name}
            </option>
          ))}
          {!blueprints.some((b) => b.id === activeBlueprintId) && (
            <option value={activeBlueprintId} className="bg-zinc-900 text-zinc-100">
              {activeBlueprintName}
            </option>
          )}
        </select>

        <button
          onClick={onTogglePlay}
          className="flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
        >
          {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {isPlaying ? 'Live' : 'Paused'}
        </button>
      </div>

      {/* Center: Clean Monochrome Tabular Telemetry Strip */}
      <div className="pointer-events-auto flex items-center divide-x divide-white/10 rounded-xl border border-white/10 bg-[#0c0c0e]/90 px-1 py-1.5 shadow-xl backdrop-blur-md">
        <div className="px-3">
          <div className="text-[9px] font-medium uppercase tracking-wider text-zinc-500">Health</div>
          <div
            className={`font-mono text-xs font-semibold tabular-nums ${
              metrics.healthScore >= 85
                ? 'text-emerald-400'
                : metrics.healthScore >= 60
                  ? 'text-amber-400'
                  : 'text-rose-400'
            }`}
          >
            {metrics.healthScore}%
          </div>
        </div>

        <div className="px-3">
          <div className="text-[9px] font-medium uppercase tracking-wider text-zinc-500">
            Throughput
          </div>
          <div className="font-mono text-xs font-semibold tabular-nums text-zinc-100">
            {metrics.totalRps} <span className="font-normal text-zinc-500">rps</span>
          </div>
        </div>

        <div className="px-3">
          <div className="text-[9px] font-medium uppercase tracking-wider text-zinc-500">
            P95 Latency
          </div>
          <div
            className={`font-mono text-xs font-semibold tabular-nums ${
              metrics.p95LatencyMs > 1800 ? 'text-rose-400' : 'text-zinc-100'
            }`}
          >
            {metrics.p95LatencyMs}ms
          </div>
        </div>

        <div className="px-3">
          <div className="text-[9px] font-medium uppercase tracking-wider text-zinc-500">
            429 / Err
          </div>
          <div
            className={`font-mono text-xs font-semibold tabular-nums ${
              errPct > 5 ? 'text-rose-400' : 'text-zinc-300'
            }`}
          >
            {errPct}%
          </div>
        </div>

        <div className="px-3">
          <div className="text-[9px] font-medium uppercase tracking-wider text-zinc-500">
            Est. AWS / Mo
          </div>
          <div className="font-mono text-xs font-semibold tabular-nums text-amber-300">
            {fmtUsd(metrics.totalMonthlyCost)}
          </div>
        </div>

        {metrics.monthlySavings > 100 && (
          <div className="hidden px-3 xl:block">
            <div className="text-[9px] font-medium uppercase tracking-wider text-zinc-500">
              Saved
            </div>
            <div className="font-mono text-xs font-semibold tabular-nums text-emerald-400">
              -{fmtUsd(metrics.monthlySavings)}
            </div>
          </div>
        )}
      </div>

      {/* Right: Import / Export */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-[#0c0c0e]/90 p-1 shadow-xl backdrop-blur-md">
        <button
          onClick={onOpenImport}
          className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-2.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white"
        >
          <Upload className="h-3.5 w-3.5" />
          Import IaC
        </button>
        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <Download className="h-3.5 w-3.5" />
          Export
        </button>
      </div>
    </header>
  );
};
