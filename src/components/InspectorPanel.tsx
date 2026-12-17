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
import { AWS_SERVICE_CATALOG, BEDROCK_MODELS } from '../engine/models';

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
    <aside className="pointer-events-none fixed top-20 right-4 bottom-24 z-20 flex w-76 flex-col justify-between gap-3">
      {selectedNode ? (
        <div className="glass-card pointer-events-auto flex max-h-[65%] flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: AWS_SERVICE_CATALOG[selectedNode.type].color }}
              />
              <div>
                <h3 className="text-xs font-bold text-slate-900">{selectedNode.label}</h3>
                <p className="text-[10px] text-slate-500">
                  {selectedNode.sublabel || AWS_SERVICE_CATALOG[selectedNode.type].awsService}
                </p>
              </div>
            </div>
            <button
              onClick={onCloseInspector}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {runtimeState && (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-slate-900/[0.04] p-2.5">
                  <div className="text-[10px] font-medium text-slate-500">Throughput</div>
                  <div className="font-mono text-sm font-bold tabular-nums text-slate-900">
                    {runtimeState.rps} rps
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/[0.04] p-2.5">
                  <div className="text-[10px] font-medium text-slate-500">Est. Cost</div>
                  <div className="font-mono text-sm font-bold tabular-nums text-slate-900">
                    ${runtimeState.monthlyCost.toLocaleString()}/mo
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/[0.04] p-2.5">
                  <div className="text-[10px] font-medium text-slate-500">Latency</div>
                  <div className="font-mono text-sm font-bold tabular-nums text-slate-900">
                    {runtimeState.latencyMs} ms
                  </div>
                </div>
                <div className="rounded-xl bg-slate-900/[0.04] p-2.5">
                  <div className="text-[10px] font-medium text-slate-500">Saturation</div>
                  <div
                    className={`font-mono text-sm font-bold tabular-nums ${
                      runtimeState.utilization > 0.95
                        ? 'text-rose-600'
                        : runtimeState.utilization > 0.72
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                    }`}
                  >
                    {Math.round(runtimeState.utilization * 100)}%
                  </div>
                </div>
              </div>
            )}

            {(selectedNode.type === 'bedrock' || selectedNode.type === 'bedrock_fallback') && (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white/70 p-3">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Bedrock Model
                  </label>
                  <select
                    value={selectedNode.config.model ?? 'claude-sonnet'}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, model: e.target.value as LLMModelId },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-[#5B6CFF]"
                  >
                    {Object.values(BEDROCK_MODELS).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (${m.inputPer1M}/${m.outputPer1M})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-[10px] font-medium text-slate-500">
                    <span>TPM Quota</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {((selectedNode.config.tpmLimit ?? 750_000) / 1000).toFixed(0)}K
                    </span>
                  </div>
                  <input
                    type="range"
                    min={200_000}
                    max={4_000_000}
                    step={100_000}
                    value={selectedNode.config.tpmLimit ?? 750_000}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, tpmLimit: parseInt(e.target.value, 10) },
                      }))
                    }
                    className="h-1.5 w-full cursor-pointer accent-[#5B6CFF]"
                  />
                </div>

                <label className="flex cursor-pointer items-center justify-between pt-0.5">
                  <span className="text-xs font-medium text-slate-700">Prompt Caching</span>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedNode.config.promptCaching)}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, (n) => ({
                        ...n,
                        config: { ...n.config, promptCaching: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#5B6CFF]"
                  />
                </label>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() =>
                  onUpdateNode(selectedNode.id, (n) => ({
                    ...n,
                    config: { ...n.config, offline: !n.config.offline },
                  }))
                }
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  selectedNode.config.offline
                    ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                    : 'bg-rose-500/12 text-rose-600 hover:bg-rose-500/20'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                {selectedNode.config.offline ? 'Revive Service' : 'Kill Service'}
              </button>

              {selectedNode.type !== 'users' && (
                <button
                  onClick={() => onDeleteNode(selectedNode.id)}
                  className="rounded-xl bg-slate-900/5 p-2 text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-600"
                  title="Remove resource"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div />
      )}

      {/* VeloHub-Style Frosted Live Telemetry Feed */}
      <div className="glass-card pointer-events-auto flex max-h-44 flex-col overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200/80 px-3.5 py-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
            <Terminal className="h-3.5 w-3.5 text-[#5B6CFF]" />
            CloudWatch Alerts
          </div>
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
        </div>
        <div className="flex-1 space-y-1.5 overflow-y-auto p-3 text-[11px]">
          {events.map((ev) => (
            <div key={ev.id} className="flex items-start gap-2 leading-snug">
              {ev.severity === 'critical' ? (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
              ) : ev.severity === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
              ) : (
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#5B6CFF]" />
              )}
              <div>
                <span className="mr-1.5 font-mono text-[10px] text-slate-400">{ev.timestamp}</span>
                <span
                  className={
                    ev.severity === 'critical'
                      ? 'font-medium text-rose-600'
                      : ev.severity === 'success'
                        ? 'font-medium text-emerald-700'
                        : 'text-slate-600'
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
