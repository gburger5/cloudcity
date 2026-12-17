import React from 'react';
import {
  Activity,
  DollarSign,
  Download,
  Flame,
  Gauge,
  Pause,
  Play,
  ShieldAlert,
  TrendingDown,
  Upload,
} from 'lucide-react';
import type { Blueprint, SimMetrics } from '../types/city';

interface TopHudProps {
  blueprints: Blueprint[];
  activeBlueprintId: string;
  activeBlueprintName: string;
  metrics: SimMetrics;
  isPlaying: boolean;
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
  onSelectBlueprint,
  onTogglePlay,
  onOpenImport,
  onOpenExport,
}) => {
  const healthColor =
    metrics.healthScore >= 85
      ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
      : metrics.healthScore >= 60
        ? 'text-amber-400 border-amber-500/30 bg-amber-500/10'
        : 'text-rose-400 border-rose-500/40 bg-rose-500/15 animate-pulse';

  return (
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex items-center justify-between gap-2 px-3 py-2.5">
      {/* Brand + Blueprint Switcher */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-2.5 rounded-2xl border border-slate-700/60 bg-slate-950/85 px-3 py-1.5 shadow-2xl backdrop-blur-xl">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-indigo-600 shadow-lg shadow-sky-500/25">
            <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="currentColor">
              <polygon points="12,2 22,8 12,14 2,8" opacity="0.95" />
              <polygon points="2,8 12,14 12,22 2,16" opacity="0.7" />
              <polygon points="22,8 12,14 12,22 22,16" opacity="0.5" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold tracking-tight text-white">CloudCity</span>
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                OSS
              </span>
            </div>
            <p className="text-[10px] text-slate-400">SimCity for Cloud &amp; AI</p>
          </div>
        </div>

        <div className="h-6 w-px bg-slate-800" />

        <select
          value={activeBlueprintId}
          onChange={(e) => onSelectBlueprint(e.target.value)}
          className="cursor-pointer rounded-lg border border-slate-700/70 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-100 outline-none transition hover:border-sky-500/60 focus:border-sky-400"
          aria-label="Select architecture blueprint"
        >
          {blueprints.map((bp) => (
            <option key={bp.id} value={bp.id}>
              {bp.name} ({bp.badge})
            </option>
          ))}
          {!blueprints.some((b) => b.id === activeBlueprintId) && (
            <option value={activeBlueprintId}>{activeBlueprintName} (Imported)</option>
          )}
        </select>

        <button
          onClick={onTogglePlay}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
            isPlaying
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
          }`}
          title={isPlaying ? 'Pause simulation' : 'Resume simulation'}
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {isPlaying ? 'Live' : 'Paused'}
        </button>
      </div>

      {/* Live Telemetry Strip */}
      <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-slate-700/60 bg-slate-950/85 px-2.5 py-1.5 shadow-2xl backdrop-blur-xl">
        <div className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 ${healthColor}`}>
          <Activity className="h-3.5 w-3.5" />
          <div className="leading-none">
            <div className="text-[9px] uppercase tracking-wider opacity-80">Health</div>
            <div className="font-mono text-xs font-bold">{metrics.healthScore}%</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-2.5 py-1">
          <Gauge className="h-3.5 w-3.5 text-sky-400" />
          <div className="leading-none">
            <div className="text-[9px] uppercase tracking-wider text-slate-400">Traffic / P95</div>
            <div className="font-mono text-xs font-semibold text-slate-100">
              {metrics.totalRps} rps ·{' '}
              <span className={metrics.p95LatencyMs > 1800 ? 'text-rose-400' : 'text-sky-300'}>
                {metrics.p95LatencyMs}ms
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-2.5 py-1">
          <Flame
            className={`h-3.5 w-3.5 ${metrics.throttleRate > 0.05 || metrics.errorRate > 0.05 ? 'text-rose-400' : 'text-slate-500'}`}
          />
          <div className="leading-none">
            <div className="text-[9px] uppercase tracking-wider text-slate-400">429 / Errors</div>
            <div
              className={`font-mono text-xs font-semibold ${
                metrics.throttleRate > 0.05 || metrics.errorRate > 0.05
                  ? 'text-rose-400'
                  : 'text-emerald-400'
              }`}
            >
              {Math.round(Math.max(metrics.throttleRate, metrics.errorRate) * 100)}%
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-2.5 py-1">
          <DollarSign className="h-3.5 w-3.5 text-amber-400" />
          <div className="leading-none">
            <div className="text-[9px] uppercase tracking-wider text-amber-300/80">Est. Burn / Mo</div>
            <div className="font-mono text-xs font-bold text-amber-300">
              {fmtUsd(metrics.totalMonthlyCost)}
              <span className="ml-1 text-[10px] font-normal text-amber-200/70">
                (LLM {fmtUsd(metrics.monthlyLlmCost)})
              </span>
            </div>
          </div>
        </div>

        {metrics.monthlySavings > 100 && (
          <div className="hidden items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 xl:flex">
            <TrendingDown className="h-3.5 w-3.5 text-emerald-400" />
            <div className="leading-none">
              <div className="text-[9px] uppercase tracking-wider text-emerald-300/80">Saved</div>
              <div className="font-mono text-xs font-bold text-emerald-300">
                {fmtUsd(metrics.monthlySavings)}/mo
              </div>
            </div>
          </div>
        )}

        {metrics.blockedThreatsPerMin > 0 && (
          <div className="hidden items-center gap-1 rounded-xl border border-pink-500/30 bg-pink-500/10 px-2.5 py-1 2xl:flex">
            <ShieldAlert className="h-3.5 w-3.5 text-pink-400" />
            <div className="leading-none">
              <div className="text-[9px] uppercase tracking-wider text-pink-300/80">Blocked</div>
              <div className="font-mono text-xs font-semibold text-pink-300">
                {metrics.blockedThreatsPerMin}/m
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Import / Export Actions */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-2xl border border-slate-700/60 bg-slate-950/85 p-1.5 shadow-2xl backdrop-blur-xl">
        <button
          onClick={onOpenImport}
          className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400"
        >
          <Upload className="h-3.5 w-3.5" />
          Import IaC / AWS
        </button>
        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
          title="Export Terraform or JSON"
        >
          <Download className="h-3.5 w-3.5" />
          Export
        </button>
      </div>
    </header>
  );
};
