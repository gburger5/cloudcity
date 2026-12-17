import React, { useState } from 'react';
import {
  ArrowUpRight,
  GripVertical,
  Play,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Blueprint, CityEdge, CityNode, LLMModelId, NodeType } from '../types/city';
import { AWS_SERVICE_CATALOG, BEDROCK_MODELS } from '../engine/models';

interface LandingStudioProps {
  blueprints: Blueprint[];
  activeBlueprintId: string;
  nodes: CityNode[];
  edges: CityEdge[];
  baseRps: number;
  region: string;
  onSelectBlueprint: (id: string) => void;
  onChangeBaseRps: (rps: number) => void;
  onChangeRegion: (region: string) => void;
  onChangePrimaryModel: (model: LLMModelId) => void;
  onDropNewNode: (type: NodeType, gx: number, gy: number) => void;
  onMoveNode: (nodeId: string, gx: number, gy: number) => void;
  onDeleteNode: (nodeId: string) => void;
  onClearBoard: () => void;
  onOpenImport: () => void;
  onLaunch3D: () => void;
}

const CATEGORIES: Array<
  | 'Edge & Security'
  | 'Compute & Containers'
  | 'Messaging & Events'
  | 'GenAI (Bedrock)'
  | 'Data & Storage'
> = [
  'Edge & Security',
  'Compute & Containers',
  'Messaging & Events',
  'GenAI (Bedrock)',
  'Data & Storage',
];

const COLS = 13;
const ROWS = 9;

export const LandingStudio: React.FC<LandingStudioProps> = ({
  blueprints,
  activeBlueprintId,
  nodes,
  edges,
  baseRps,
  region,
  onSelectBlueprint,
  onChangeBaseRps,
  onChangeRegion,
  onChangePrimaryModel,
  onDropNewNode,
  onMoveNode,
  onDeleteNode,
  onClearBoard,
  onOpenImport,
  onLaunch3D,
}) => {
  const [dragOverCell, setDragOverCell] = useState<{ gx: number; gy: number } | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);

  const primaryBedrock = nodes.find((n) => n.type === 'bedrock');
  const currentModel: LLMModelId = primaryBedrock?.config.model ?? 'claude-sonnet';
  const activeBp = blueprints.find((b) => b.id === activeBlueprintId);

  const handleDropOnCell = (e: React.DragEvent, gx: number, gy: number) => {
    e.preventDefault();
    setDragOverCell(null);
    const existingId = e.dataTransfer.getData('application/cloudcity-node-id');
    const newType = e.dataTransfer.getData('application/cloudcity-service-type') as NodeType;

    if (existingId) {
      onMoveNode(existingId, gx, gy);
      setDraggingNodeId(null);
    } else if (newType && AWS_SERVICE_CATALOG[newType]) {
      onDropNewNode(newType, gx, gy);
    }
  };

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F4F6FA] text-slate-900">
      {/* Crisp Light Top Navigation (Synergy Codes / Figma Dribbble style) */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200/90 bg-white px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#5B6CFF] text-white shadow-sm shadow-[#5B6CFF]/30">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
              <polygon points="12,3 21,8 12,13 3,8" opacity="0.95" />
              <polygon points="3,8 12,13 12,21 3,16" opacity="0.65" />
              <polygon points="21,8 12,13 12,21 21,16" opacity="0.4" />
            </svg>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-sm font-bold tracking-tight text-slate-900">CloudCity</span>
            <span className="text-xs font-medium text-slate-400">AWS 3D Architecture Studio</span>
            <span className="hidden rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 sm:inline">
              100% Local · $0 Backend
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onOpenImport}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5 text-[#5B6CFF]" />
            Import TF / CDK / AWS
          </button>
          <button
            onClick={onLaunch3D}
            className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
          >
            <Play className="h-3 w-3 fill-current" />
            Launch 3D City
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split Studio */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar: Reference Architectures + Draggable AWS Node Library */}
        <aside className="flex w-76 shrink-0 flex-col overflow-y-auto border-r border-slate-200/90 bg-white">
          <div className="border-b border-slate-100 p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                Reference Architectures
              </span>
              <button
                onClick={onClearBoard}
                className="flex items-center gap-1 text-[11px] font-medium text-slate-400 transition hover:text-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                Blank
              </button>
            </div>
            <div className="space-y-1">
              {blueprints.map((bp) => {
                const active = bp.id === activeBlueprintId;
                return (
                  <button
                    key={bp.id}
                    onClick={() => onSelectBlueprint(bp.id)}
                    className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? 'border-[#5B6CFF]/40 bg-[#5B6CFF]/8 text-[#4353e8]'
                        : 'border-transparent bg-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold">{bp.name}</span>
                      <span
                        className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          active ? 'bg-[#5B6CFF]/15 text-[#5B6CFF]' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {bp.badge}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 space-y-4 p-4">
            <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
              Drag AWS Services Onto Grid
            </div>
            {CATEGORIES.map((cat) => {
              const items = Object.values(AWS_SERVICE_CATALOG).filter(
                (item) => item.category === cat && item.type !== 'users'
              );
              return (
                <div key={cat}>
                  <div className="mb-1.5 text-[10px] font-semibold text-slate-400">{cat}</div>
                  <div className="space-y-1.5">
                    {items.map((svc) => (
                      <div
                        key={svc.type}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/cloudcity-service-type', svc.type);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        className="group flex cursor-grab items-center justify-between rounded-xl border border-slate-200/80 bg-white px-2.5 py-2 shadow-2xs transition hover:border-[#5B6CFF]/50 hover:shadow-sm active:cursor-grabbing"
                      >
                        <div className="flex items-center gap-2.5 overflow-hidden">
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                            style={{ backgroundColor: `${svc.color}18` }}
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: svc.color }}
                            />
                          </span>
                          <span className="truncate text-xs font-semibold text-slate-700">
                            {svc.label}
                          </span>
                        </div>
                        <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-slate-500" />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Main Alabaster Dot-Grid Workspace (Synergy Codes / Workflow Builder style) */}
        <main className="flex flex-1 flex-col overflow-hidden p-6">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                {activeBp ? activeBp.name : 'Custom AWS Architecture'}
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">
                {activeBp
                  ? activeBp.tagline
                  : 'Drag AWS services onto the blueprint grid, then launch the interactive 3D clay city.'}
              </p>
            </div>
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-slate-500">
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">
                {nodes.length} resources
              </span>
              <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">
                {edges.length} links
              </span>
            </div>
          </div>

          {/* Crisp Light Dot-Grid Canvas */}
          <div
            className="relative flex-1 overflow-hidden rounded-2xl border border-slate-200/90 bg-[#F7F9FC] p-4 shadow-inner"
            style={{
              backgroundImage: 'radial-gradient(#cbd5e1 1.1px, transparent 1.1px)',
              backgroundSize: '20px 20px',
            }}
          >
            <div className="pointer-events-none absolute top-2.5 left-5 right-5 flex text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
              <span className="w-[38%]">Public / Edge Subnet</span>
              <span className="w-[24%]">Private Compute Tier</span>
              <span className="w-[38%]">Data &amp; Bedrock AI Tier</span>
            </div>

            <svg className="pointer-events-none absolute inset-4 mt-4 h-[calc(100%-48px)] w-[calc(100%-32px)]">
              {edges.map((edge) => {
                const src = nodeMap.get(edge.from);
                const dst = nodeMap.get(edge.to);
                if (!src || !dst) return null;
                const x1 = `${((src.gx + 0.5) / COLS) * 100}%`;
                const y1 = `${((src.gy + 0.5) / ROWS) * 100}%`;
                const x2 = `${((dst.gx + 0.5) / COLS) * 100}%`;
                const y2 = `${((dst.gy + 0.5) / ROWS) * 100}%`;
                return (
                  <line
                    key={edge.id}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={edge.kind === 'fallback' ? '#10b981' : '#94a3b8'}
                    strokeWidth={1.75}
                    strokeDasharray={edge.kind === 'fallback' ? '5 4' : undefined}
                    strokeOpacity={0.75}
                  />
                );
              })}
            </svg>

            <div
              className="relative mt-4 grid h-[calc(100%-16px)] w-full gap-2"
              style={{
                gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: ROWS }).map((_, gy) =>
                Array.from({ length: COLS }).map((__, gx) => {
                  const occupant = nodes.find((n) => n.gx === gx && n.gy === gy);
                  const isOver = dragOverCell?.gx === gx && dragOverCell?.gy === gy;
                  const spec = occupant ? AWS_SERVICE_CATALOG[occupant.type] : null;

                  return (
                    <div
                      key={`${gx}-${gy}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (!isOver) setDragOverCell({ gx, gy });
                      }}
                      onDragLeave={() => {
                        if (isOver) setDragOverCell(null);
                      }}
                      onDrop={(e) => handleDropOnCell(e, gx, gy)}
                      className={`relative flex items-center justify-center rounded-xl border transition ${
                        isOver
                          ? 'border-[#5B6CFF] bg-[#5B6CFF]/10'
                          : occupant
                            ? 'border-transparent'
                            : 'border-transparent hover:border-slate-300/70 hover:bg-white/50'
                      }`}
                    >
                      {occupant && spec && (
                        <div
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/cloudcity-node-id', occupant.id);
                            setDraggingNodeId(occupant.id);
                          }}
                          onDragEnd={() => setDraggingNodeId(null)}
                          className={`group relative flex h-full w-full cursor-grab flex-col items-center justify-center rounded-xl border bg-white px-2 py-1.5 text-center shadow-sm transition active:cursor-grabbing ${
                            draggingNodeId === occupant.id
                              ? 'opacity-40'
                              : 'border-slate-200 hover:border-[#5B6CFF] hover:ring-3 hover:ring-[#5B6CFF]/15'
                          }`}
                        >
                          <span
                            className="mb-1 flex h-5 w-5 items-center justify-center rounded-md"
                            style={{ backgroundColor: `${spec.color}1A` }}
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: spec.color }}
                            />
                          </span>
                          <span className="line-clamp-2 text-[10px] font-semibold leading-tight text-slate-800">
                            {occupant.label}
                          </span>
                          {occupant.type !== 'users' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteNode(occupant.id);
                              }}
                              className="absolute -top-1.5 -right-1.5 hidden h-4 w-4 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-xs hover:text-rose-500 group-hover:flex"
                              title="Remove"
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Clean Bottom Floating Controls Card */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white px-5 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  AWS Region
                </label>
                <select
                  value={region}
                  onChange={(e) => onChangeRegion(e.target.value)}
                  className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-[#5B6CFF]"
                >
                  <option value="us-east-1">us-east-1</option>
                  <option value="us-west-2">us-west-2</option>
                  <option value="eu-west-1">eu-west-1</option>
                </select>
              </div>

              {primaryBedrock && (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Bedrock Model
                  </label>
                  <select
                    value={currentModel}
                    onChange={(e) => onChangePrimaryModel(e.target.value as LLMModelId)}
                    className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-[#5B6CFF]"
                  >
                    {Object.values(BEDROCK_MODELS).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (${m.inputPer1M}/${m.outputPer1M})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Baseline Load</span>
                  <span className="font-mono text-slate-800">{baseRps} RPS</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={60}
                  step={0.5}
                  value={baseRps}
                  onChange={(e) => onChangeBaseRps(parseFloat(e.target.value))}
                  className="mt-2 h-1.5 w-36 cursor-pointer accent-[#5B6CFF]"
                />
              </div>
            </div>

            <button
              onClick={onLaunch3D}
              className="flex items-center gap-2 rounded-xl bg-[#5B6CFF] px-5 py-2.5 text-xs font-semibold text-white shadow-md shadow-[#5B6CFF]/25 transition hover:bg-[#4b5cf0]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Launch 3D City
            </button>
          </div>
        </main>
      </div>
    </div>
  );
};
