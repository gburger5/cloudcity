import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Power,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CityNode,
  LLMModelId,
  NodeRuntimeState,
  SimEvent,
} from '../types/city';
import { LLM_MODELS, NODE_CATALOG } from '../engine/models';

interface InspectorPanelProps {
  selectedNode: CityNode | null;
  runtimeState: NodeRuntimeState | undefined;
  events: SimEvent[];
  onCloseInspector: () => void;
  onUpdateNode: (nodeId: string, updater: (node: CityNode) => CityNode) => void;
  onDeleteNode: (nodeId: string) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  selectedNode,
  runtimeState,
  events,
  onCloseInspector,
  onUpdateNode,
  onDeleteNode,
}) => {
  return (
    <aside className="pointer-events-none fixed top-20 right-4 bottom-24 z-20 flex w-80 flex-col justify-between gap-3">
      {/* Node Inspector Card */}
      {selectedNode ? (
        <div className="pointer-events-auto flex max-h-[62%] flex-col overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-950/90 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span
                className="h-3 w-3 rounded-sm"
                style={{ backgroundColor: NODE_CATALOG[selectedNode.type].color }}
              />
              <div>
                <h3 className="text-sm font-bold text-white">{selectedNode.label}</h3>
                <p className="text-[11px] text-slate-400">
                  {selectedNode.sublabel || NODE_CATALOG[selectedNode.type].label}
                </p>
              </div>
            </div>
            <button
              onClick={onCloseInspector}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-3.5 overflow-y-auto p-4 text-xs">
            {/* Live Runtime Metrics Grid */}
            {runtimeState && (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Throughput</div>
                  <div className="font-mono text-sm font-bold text-sky-300">
                    {runtimeState.rps} rps
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Est. Cost</div>
                  <div className="font-mono text-sm font-bold text-amber-300">
                    ${runtimeState.monthlyCost.toLocaleString()}/mo
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Latency</div>
                  <div className="font-mono text-sm font-bold text-slate-100">
                    {runtimeState.latencyMs} ms
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5">
                  <div className="text-[10px] uppercase text-slate-400">Saturation</div>
                  <div
                    className={`font-mono text-sm font-bold ${
                      runtimeState.utilization > 0.95
                        ? 'text-rose-400'
                        : runtimeState.utilization > 0.72
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  >
                    {Math.round(runtimeState.utilization * 100)}%
                  </div>
                </div>
              </div>
            )}

            {/* LLM-Specific Controls */}
            {(selectedNode.type === 'llm' || selectedNode.type === 'fallback') && (
              <div className="space-y-3 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Frontier Model
                  </label>
                  <select
                    value={selectedNode.config.model ?? 'claude-sonnet'}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, model: e.target.value as LLMModelId },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white outline-none focus:border-amber-400"
                  >
                    {Object.values(LLM_MODELS).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (${m.inputPer1M}/${m.outputPer1M} per 1M)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-[10px] uppercase text-slate-400">
                    <span>TPM Quota Limit</span>
                    <span className="font-mono text-slate-200">
                      {((selectedNode.config.tpmLimit ?? 800_000) / 1000).toFixed(0)}K TPM
                    </span>
                  </div>
                  <input
                    type="range"
                    min={200_000}
                    max={4_000_000}
                    step={100_000}
                    value={selectedNode.config.tpmLimit ?? 800_000}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, tpmLimit: parseInt(e.target.value, 10) },
                      }))
                    }
                    className="h-1.5 w-full cursor-pointer accent-amber-400"
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2">
                  <span className="text-xs font-medium text-slate-200">
                    Prompt Caching (up to 90% off input)
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNode.config.promptCaching)}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, promptCaching: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-cyan-400"
                  />
                </label>
              </div>
            )}

            {/* Cache-Specific Controls */}
            {(selectedNode.type === 'cache' || selectedNode.type === 'cdn') && (
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3">
                <div className="mb-1 flex justify-between text-[10px] uppercase text-cyan-300">
                  <span>Cache Hit Ratio</span>
                  <span className="font-mono">
                    {Math.round((selectedNode.config.cacheHitRate ?? 0.35) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.9}
                  step={0.05}
                  value={selectedNode.config.cacheHitRate ?? 0.35}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, (n) => ({
                      ...n,
                      config: { ...n.config, cacheHitRate: parseFloat(e.target.value) },
                    }))
                  }
                  className="h-1.5 w-full cursor-pointer accent-cyan-400"
                />
              </div>
            )}

            {/* Infra Capacity Control */}
            {selectedNode.type !== 'llm' &&
              selectedNode.type !== 'fallback' &&
              selectedNode.type !== 'users' && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="mb-1 flex justify-between text-[10px] uppercase text-slate-400">
                    <span>Max Capacity (RPS)</span>
                    <span className="font-mono text-slate-200">
                      {selectedNode.config.maxRps ?? 500} rps
                    </span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={2500}
                    step={50}
                    value={selectedNode.config.maxRps ?? 500}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, maxRps: parseInt(e.target.value, 10) },
                      }))
                    }
                    className="h-1.5 w-full cursor-pointer accent-sky-400"
                  />
                </div>
              )}

            {/* Node Actions */}
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() =>
                  onUpdateNode(selectedNode.id, (n) => ({
                    ...n,
                    config: { ...n.config, offline: !n.config.offline },
                  }))
                }
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition ${
                  selectedNode.config.offline
                    ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                {selectedNode.config.offline ? 'Revive Node' : 'Kill Node'}
              </button>

              {selectedNode.type !== 'users' && (
                <button
                  onClick={() => onDeleteNode(selectedNode.id)}
                  className="flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-400 transition hover:border-rose-500/50 hover:text-rose-400"
                  title="Delete building"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="pointer-events-auto rounded-2xl border border-slate-800/80 bg-slate-950/75 px-3.5 py-2.5 text-xs text-slate-400 backdrop-blur-md">
          <strong className="text-slate-200">Tip:</strong> Click any building to inspect &amp; swap
          models, drag buildings to rearrange the city, or scroll to zoom.
        </div>
      )}

      {/* Live Incident & Architect Advisory Feed */}
      <div className="pointer-events-auto flex max-h-48 flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-950/85 shadow-xl backdrop-blur-xl">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-3.5 py-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
            <Terminal className="h-3.5 w-3.5 text-sky-400" />
            Live Telemetry Feed
          </div>
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
        </div>
        <div className="flex-1 space-y-1.5 overflow-y-auto p-3 font-mono text-[11px]">
          {events.map((ev) => (
            <div key={ev.id} className="flex items-start gap-2 leading-snug">
              {ev.severity === 'critical' ? (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              ) : ev.severity === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              ) : (
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
              )}
              <div>
                <span className="mr-1.5 text-slate-500">{ev.timestamp}</span>
                <span
                  className={
                    ev.severity === 'critical'
                      ? 'text-rose-300'
                      : ev.severity === 'warn'
                        ? 'text-amber-300'
                        : ev.severity === 'success'
                          ? 'text-emerald-300'
                          : 'text-slate-300'
                  }
                >
                  {ev.message}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};
