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
  'acm',
  'cognito',
  'alb',
  'apigw',
  'ec2',
  'ecs',
  'eks',
  'compute',
  'sqs',
  'sns',
  'eventbridge',
  'stepfunctions',
  'kinesis',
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
        <div className="glass-card pointer-events-auto flex max-w-4xl flex-wrap items-center justify-center gap-1.5 rounded-2xl px-3.5 py-2.5">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Drop AWS Service:
          </span>
          {BUILD_TYPES.map((t) => {
            const item = AWS_SERVICE_CATALOG[t];
            const active = placeModeType === t;
            return (
              <button
                key={t}
                onClick={() => onSelectPlaceType(active ? null : t)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border-[#5B6CFF] bg-[#5B6CFF]/10 text-[#5B6CFF]'
                    : 'border-slate-200 bg-white/90 text-slate-700 hover:border-slate-300 hover:text-slate-950'
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                {item.label}
              </button>
            );
          })}
          <button
            onClick={() => {
              setBuildTrayOpen(false);
              onSelectPlaceType(null);
            }}
            className="ml-1 rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Frosted Floating Bottom Control Pill */}
      <div className="glass-card pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl px-3.5 py-2">
        <div className="flex items-center gap-2.5 pr-2">
          <div className="leading-tight">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
              Load
            </div>
            <div className="font-mono text-xs font-bold tabular-nums text-slate-900">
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
            className="h-1.5 w-20 cursor-pointer accent-[#5B6CFF]"
          />
        </div>

        <div className="h-5 w-px bg-slate-200" />

        <button
          onClick={() =>
            onChangeChaos({
              ...chaos,
              trafficMultiplier: chaos.trafficMultiplier >= 8 ? 1 : 10,
            })
          }
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.trafficMultiplier >= 8
              ? 'bg-amber-500 text-white shadow-sm'
              : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'
          }`}
        >
          <Flame className="h-3.5 w-3.5" />
          10x Spike
        </button>

        <button
          onClick={() => toggle('quotaStorm')}
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.quotaStorm
              ? 'bg-rose-500 text-white shadow-sm'
              : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          429 Storm
        </button>

        <button
          onClick={() => toggle('primaryOutage')}
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.primaryOutage
              ? 'bg-rose-600 text-white shadow-sm'
              : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'
          }`}
        >
          <Skull className="h-3.5 w-3.5" />
          Kill AZ
        </button>

        <button
          onClick={() => toggle('wafAttackWave')}
          className={`hidden items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition lg:flex ${
            chaos.wafAttackWave
              ? 'bg-rose-500 text-white shadow-sm'
              : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          DDoS
        </button>

        <div className="h-5 w-px bg-slate-200" />

        <button
          onClick={() => toggle('promptCacheBoost')}
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.promptCacheBoost
              ? 'bg-emerald-500 text-white shadow-sm'
              : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Prompt Cache
        </button>

        <button
          onClick={() => toggle('crossRegionRouter')}
          className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
            chaos.crossRegionRouter
              ? 'bg-emerald-500 text-white shadow-sm'
              : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'
          }`}
        >
          <GitBranch className="h-3.5 w-3.5" />
          Router
        </button>

        <div className="h-5 w-px bg-slate-200" />

        <button
          onClick={() => {
            const next = !buildTrayOpen;
            setBuildTrayOpen(next);
            if (!next) onSelectPlaceType(null);
          }}
          className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
            buildTrayOpen || placeModeType
              ? 'bg-[#5B6CFF] text-white'
              : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>

        <button
          onClick={onToggleConnectMode}
          className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
            connectMode
              ? 'bg-[#5B6CFF] text-white'
              : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'
          }`}
        >
          <Link2 className="h-3.5 w-3.5" />
          Wire
        </button>

        <button
          onClick={onResetChaos}
          className="rounded-xl p-1.5 text-slate-500 transition hover:bg-slate-900/10 hover:text-slate-900"
          title="Reset simulation"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
