import React, { useState } from 'react';
import {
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
import { AWS_SERVICE_CATALOG } from '../engine/models';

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
  'waf',
  'alb',
  'apigw',
  'ec2',
  'ecs',
  'compute',
  'sqs',
  'cache',
  'guardrail',
  'opensearch',
  'bedrock',
  'bedrock_fallback',
  'dynamodb',
  'aurora',
  's3',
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
      {buildTrayOpen && (
        <div className="pointer-events-auto flex max-w-4xl flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-sky-500/35 bg-slate-950/92 px-3 py-2 shadow-2xl backdrop-blur-xl">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-sky-400">
            Drop AWS Service:
          </span>
          {BUILD_TYPES.map((t) => {
            const item = AWS_SERVICE_CATALOG[t];
            const active = placeModeType === t;
            return (
              <button
                key={t}
                onClick={() => onSelectPlaceType(active ? null : t)}
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-sky-400 bg-sky-500/25 text-white shadow-inner'
                    : 'border-slate-700/80 bg-slate-900/90 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: item.color }} />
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

      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#0c0c0e]/92 px-3 py-2 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-2 pr-2">
          <div className="leading-tight">
            <div className="text-[9px] font-medium uppercase tracking-wider text-zinc-500">
              Load
            </div>
            <div className="font-mono text-xs font-semibold tabular-nums text-zinc-100">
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
            className="h-1 w-20 cursor-pointer accent-zinc-200"
          />
        </div>

        <div className="h-5 w-px bg-white/10" />

        <button
          onClick={() =>
            onChangeChaos({
              ...chaos,
              trafficMultiplier: chaos.trafficMultiplier >= 8 ? 1 : 10,
            })
          }
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            chaos.trafficMultiplier >= 8
              ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
              : 'border-white/[0.08] bg-zinc-900 text-zinc-300 hover:border-white/20 hover:text-white'
          }`}
        >
          <Flame className="h-3.5 w-3.5 text-amber-400" />
          10x Spike
        </button>

        <button
          onClick={() => toggle('quotaStorm')}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            chaos.quotaStorm
              ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
              : 'border-white/[0.08] bg-zinc-900 text-zinc-300 hover:border-white/20 hover:text-white'
          }`}
        >
          <Zap className="h-3.5 w-3.5 text-rose-400" />
          429 Storm
        </button>

        <button
          onClick={() => toggle('primaryOutage')}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            chaos.primaryOutage
              ? 'border-rose-500/60 bg-rose-600/20 text-rose-200'
              : 'border-white/[0.08] bg-zinc-900 text-zinc-300 hover:border-white/20 hover:text-white'
          }`}
        >
          <Skull className="h-3.5 w-3.5 text-rose-400" />
          Kill AZ
        </button>

        <button
          onClick={() => toggle('wafAttackWave')}
          className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition lg:flex ${
            chaos.wafAttackWave
              ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
              : 'border-white/[0.08] bg-zinc-900 text-zinc-300 hover:border-white/20 hover:text-white'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5 text-zinc-400" />
          DDoS
        </button>

        <div className="h-5 w-px bg-white/10" />

        <button
          onClick={() => toggle('promptCacheBoost')}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            chaos.promptCacheBoost
              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
              : 'border-white/[0.08] bg-zinc-900 text-zinc-300 hover:border-white/20 hover:text-white'
          }`}
          title="Enable Bedrock Prompt Caching + ElastiCache Redis optimization"
        >
          <Sparkles className="h-3.5 w-3.5 text-zinc-400" />
          Prompt Cache
        </button>

        <button
          onClick={() => toggle('crossRegionRouter')}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            chaos.crossRegionRouter
              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
              : 'border-white/[0.08] bg-zinc-900 text-zinc-300 hover:border-white/20 hover:text-white'
          }`}
          title="Enable Bedrock Intelligent Prompt Routing"
        >
          <GitBranch className="h-3.5 w-3.5 text-zinc-400" />
          Router
        </button>

        <div className="h-5 w-px bg-white/10" />

        <button
          onClick={() => {
            const next = !buildTrayOpen;
            setBuildTrayOpen(next);
            if (!next) onSelectPlaceType(null);
          }}
          className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            buildTrayOpen || placeModeType
              ? 'border-white/30 bg-zinc-800 text-white'
              : 'border-white/[0.08] bg-zinc-900 text-zinc-300 hover:border-white/20 hover:text-white'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>

        <button
          onClick={onToggleConnectMode}
          className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            connectMode
              ? 'border-white/30 bg-zinc-800 text-white'
              : 'border-white/[0.08] bg-zinc-900 text-zinc-300 hover:border-white/20 hover:text-white'
          }`}
        >
          <Link2 className="h-3.5 w-3.5" />
          Wire
        </button>

        <button
          onClick={onResetChaos}
          className="rounded-lg border border-white/[0.08] bg-zinc-900 p-1.5 text-zinc-400 transition hover:border-white/20 hover:text-white"
          title="Reset chaos controls"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
