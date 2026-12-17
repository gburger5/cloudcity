import React, { useState } from 'react';
import {
  Cpu,
  Flame,
  GitBranch,
  Link2,
  Plus,
  RotateCcw,
  ShieldAlert,
  Skull,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { ChaosState, NodeType } from '../types/city';
import { NODE_CATALOG } from '../engine/models';

interface ChaosToolbarProps {
  chaos: ChaosState;
  placeModeType: NodeType | null;
  connectMode: boolean;
  onChangeChaos: (next: ChaosState) => void;
  onResetChaos: () => void;
  onSelectPlaceType: (type: NodeType | null) => void;
  onToggleConnectMode: () => void;
}

const BUILD_TYPES: NodeType[] = [
  'cdn',
  'apigw',
  'guardrail',
  'cache',
  'compute',
  'agent',
  'vectordb',
  'llm',
  'fallback',
  'database',
];

export const ChaosToolbar: React.FC<ChaosToolbarProps> = ({
  chaos,
  placeModeType,
  connectMode,
  onChangeChaos,
  onResetChaos,
  onSelectPlaceType,
  onToggleConnectMode,
}) => {
  const [buildTrayOpen, setBuildTrayOpen] = useState(false);

  const toggle = (key: keyof Omit<ChaosState, 'trafficMultiplier'>) => {
    onChangeChaos({ ...chaos, [key]: !chaos[key] });
  };

  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2.5 px-4">
      {/* Build Palette Drawer */}
      {buildTrayOpen && (
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-sky-500/35 bg-slate-950/92 px-3 py-2 shadow-2xl backdrop-blur-xl">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-sky-400">
            Click tile to place:
          </span>
          {BUILD_TYPES.map((t) => {
            const item = NODE_CATALOG[t];
            const active = placeModeType === t;
            return (
              <button
                key={t}
                onClick={() => onSelectPlaceType(active ? null : t)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-sky-400 bg-sky-500/25 text-white shadow-inner'
                    : 'border-slate-700/80 bg-slate-900/90 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </button>
            );
          })}
          <button
            onClick={() => {
              setBuildTrayOpen(false);
              onSelectPlaceType(null);
            }}
            className="ml-1 rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Control Deck */}
      <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-slate-700/70 bg-slate-950/88 px-3.5 py-2.5 shadow-2xl backdrop-blur-xl">
        {/* Traffic Multiplier Slider */}
        <div className="flex items-center gap-2.5 pr-2">
          <div className="leading-tight">
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
              Load Surge
            </div>
            <div className="font-mono text-xs font-bold text-sky-300">
              {chaos.trafficMultiplier.toFixed(1)}x
            </div>
          </div>
          <input
            type="range"
            min={0.5}
            max={15}
            step={0.5}
            value={chaos.trafficMultiplier}
            onChange={(e) =>
              onChangeChaos({ ...chaos, trafficMultiplier: parseFloat(e.target.value) })
            }
            className="h-1.5 w-24 cursor-pointer accent-sky-400"
          />
        </div>

        <div className="h-6 w-px bg-slate-800" />

        {/* Chaos Buttons */}
        <button
          onClick={() =>
            onChangeChaos({
              ...chaos,
              trafficMultiplier: chaos.trafficMultiplier >= 8 ? 1 : 10,
            })
          }
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.trafficMultiplier >= 8
              ? 'border-orange-500 bg-orange-500/25 text-orange-200 shadow-lg shadow-orange-500/20'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-orange-500/60'
          }`}
        >
          <Flame className="h-3.5 w-3.5 text-orange-400" />
          10x Spike
        </button>

        <button
          onClick={() => toggle('quotaStorm')}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.quotaStorm
              ? 'border-rose-500 bg-rose-500/25 text-rose-200 shadow-lg shadow-rose-500/20'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-rose-500/60'
          }`}
        >
          <Zap className="h-3.5 w-3.5 text-rose-400" />
          429 Quota Storm
        </button>

        <button
          onClick={() => toggle('primaryOutage')}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.primaryOutage
              ? 'border-red-500 bg-red-600/30 text-red-100 shadow-lg shadow-red-500/25'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-red-500/60'
          }`}
        >
          <Skull className="h-3.5 w-3.5 text-red-400" />
          Kill us-east-1
        </button>

        <button
          onClick={() => toggle('promptInjectionWave')}
          className={`hidden items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition lg:flex ${
            chaos.promptInjectionWave
              ? 'border-pink-500 bg-pink-500/25 text-pink-200'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-pink-500/60'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5 text-pink-400" />
          Attack Wave
        </button>

        <div className="h-6 w-px bg-slate-800" />

        {/* Optimization Buttons */}
        <button
          onClick={() => toggle('semanticCacheBoost')}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.semanticCacheBoost
              ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200 shadow-lg shadow-cyan-500/20'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-cyan-400/60'
          }`}
          title="Boost Semantic Cache + Prompt Caching across LLMs"
        >
          <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
          Prompt Cache
        </button>

        <button
          onClick={() => toggle('smartRouterBoost')}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.smartRouterBoost
              ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-lg shadow-emerald-500/20'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-emerald-400/60'
          }`}
          title="Route 65% of simple queries to fast/cheap failover model tier"
        >
          <GitBranch className="h-3.5 w-3.5 text-emerald-400" />
          Smart Router
        </button>

        <div className="h-6 w-px bg-slate-800" />

        {/* Sandbox Build & Connect */}
        <button
          onClick={() => {
            const next = !buildTrayOpen;
            setBuildTrayOpen(next);
            if (!next) onSelectPlaceType(null);
          }}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            buildTrayOpen || placeModeType
              ? 'border-sky-400 bg-sky-500/25 text-sky-200'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-sky-400/60'
          }`}
        >
          <Plus className="h-3.5 w-3.5 text-sky-400" />
          Build
        </button>

        <button
          onClick={onToggleConnectMode}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            connectMode
              ? 'border-indigo-400 bg-indigo-500/25 text-indigo-200'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-indigo-400/60'
          }`}
          title="Click two buildings to connect them with a data road"
        >
          <Link2 className="h-3.5 w-3.5 text-indigo-400" />
          Wire
        </button>

        <button
          onClick={onResetChaos}
          className="rounded-xl border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 transition hover:border-slate-600 hover:text-white"
          title="Reset all chaos toggles"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
