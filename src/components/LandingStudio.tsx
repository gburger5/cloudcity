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
  'Edge & Network' | 'Compute & Integration' | 'GenAI (Bedrock)' | 'Data & Storage'
> = ['Edge & Network', 'Compute & Integration', 'GenAI (Bedrock)', 'Data & Storage'];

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
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#09090b] text-zinc-100">
      {/* Minimal Hairline Top Navigation (Linear / Vercel aesthetic) */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#09090b] px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-zinc-900">
            <svg viewBox="0 0 24 24" className="h-4 w-4 text-zinc-100" fill="currentColor">
              <polygon points="12,3 21,8 12,13 3,8" opacity="0.95" />
              <polygon points="3,8 12,13 12,21 3,16" opacity="0.55" />
              <polygon points="21,8 12,13 12,21 21,16" opacity="0.35" />
            </svg>
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-sm font-semibold tracking-tight text-white">CloudCity</span>
            <span className="text-xs text-zinc-500">AWS 3D Architecture Studio</span>
            <span className="hidden rounded border border-white/10 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 sm:inline">
              Local-only · $0 backend
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onOpenImport}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900/80 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:bg-zinc-800 hover:text-white"
          >
            <Upload className="h-3.5 w-3.5 text-zinc-400" />
            Import TF / CDK / AWS
          </button>
          <button
            onClick={onLaunch3D}
            className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white"
          >
            <Play className="h-3 w-3 fill-current" />
            Launch 3D View
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split Studio */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Rail: Reference Architectures + Draggable AWS Components */}
        <aside className="flex w-76 shrink-0 flex-col overflow-y-auto border-r border-white/[0.08] bg-[#0c0c0e]">
          {/* Reference Architectures */}
          <div className="border-b border-white/[0.08] p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                Reference Architectures
              </span>
              <button
                onClick={onClearBoard}
                className="flex items-center gap-1 text-[11px] text-zinc-500 transition hover:text-zinc-200"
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
                    className={`w-full rounded-lg border px-3 py-2 text-left transition ${
                      active
                        ? 'border-white/15 bg-zinc-800/80 text-white'
                        : 'border-transparent bg-transparent text-zinc-400 hover:bg-zinc-900/70 hover:text-zinc-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium">{bp.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                        {bp.badge}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Draggable AWS Service Library */}
          <div className="flex-1 space-y-4 p-4">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
              AWS Services (Drag onto Grid)
            </div>
            {CATEGORIES.map((cat) => {
              const items = Object.values(AWS_SERVICE_CATALOG).filter(
                (item) => item.category === cat && item.type !== 'users'
              );
              return (
                <div key={cat}>
                  <div className="mb-1.5 text-[10px] font-medium text-zinc-500">{cat}</div>
                  <div className="space-y-1">
                    {items.map((svc) => (
                      <div
                        key={svc.type}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/cloudcity-service-type', svc.type);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        className="group flex cursor-grab items-center justify-between rounded-lg border border-white/[0.06] bg-zinc-900/50 px-2.5 py-1.5 transition hover:border-white/15 hover:bg-zinc-900 active:cursor-grabbing"
                      >
                        <div className="flex items-center gap-2 overflow-hidden">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: svc.color }}
                          />
                          <span className="truncate text-xs font-medium text-zinc-200">
                            {svc.label}
                          </span>
                        </div>
                        <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-600 group-hover:text-zinc-400" />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Main Canvas Workspace */}
        <main className="flex flex-1 flex-col overflow-hidden bg-[#09090b] p-6">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-white">
                {activeBp ? activeBp.name : 'Custom AWS Architecture'}
              </h1>
              <p className="mt-0.5 text-xs text-zinc-400">
                {activeBp
                  ? activeBp.tagline
                  : 'Drag AWS services onto the blueprint grid, then launch the interactive 3D diorama.'}
              </p>
            </div>
            <div className="flex items-center gap-4 font-mono text-[11px] text-zinc-400">
              <span>{nodes.length} resources</span>
              <span>{edges.length} links</span>
            </div>
          </div>

          {/* Precision Dot-Grid Blueprint Canvas */}
          <div
            className="relative flex-1 overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e0e11] p-4"
            style={{
              backgroundImage:
                'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          >
            {/* Subnet Zone Subtle Headers */}
            <div className="pointer-events-none absolute top-2.5 left-4 right-4 flex text-[10px] font-mono uppercase tracking-widest text-zinc-600">
              <span className="w-[38%]">Public / Edge Subnet</span>
              <span className="w-[24%]">Private Compute Tier</span>
              <span className="w-[38%]">Data &amp; Bedrock AI Tier</span>
            </div>

            {/* Connection Lines */}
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
                    stroke={edge.kind === 'fallback' ? '#10b981' : '#71717a'}
                    strokeWidth={1.5}
                    strokeDasharray={edge.kind === 'fallback' ? '4 4' : undefined}
                    strokeOpacity={0.55}
                  />
                );
              })}
            </svg>

            {/* 13x9 Interactive Drop Grid */}
            <div
              className="relative mt-4 grid h-[calc(100%-16px)] w-full gap-1.5"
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
                      className={`relative flex items-center justify-center rounded-lg border transition ${
                        isOver
                          ? 'border-zinc-400 bg-white/10'
                          : occupant
                            ? 'border-transparent'
                            : 'border-transparent hover:border-white/[0.06] hover:bg-white/[0.02]'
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
                          className={`group relative flex h-full w-full cursor-grab flex-col items-center justify-center rounded-lg border px-1.5 py-1 text-center transition active:cursor-grabbing ${
                            draggingNodeId === occupant.id
                              ? 'opacity-35'
                              : 'border-white/12 bg-[#16161a] hover:border-white/30'
                          }`}
                        >
                          <span
                            className="mb-1 h-1.5 w-5 rounded-full"
                            style={{ backgroundColor: spec.color }}
                          />
                          <span className="line-clamp-2 text-[10px] font-medium leading-tight text-zinc-100">
                            {occupant.label}
                          </span>
                          {occupant.type !== 'users' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteNode(occupant.id);
                              }}
                              className="absolute -top-1.5 -right-1.5 hidden h-4 w-4 items-center justify-center rounded-full border border-white/15 bg-zinc-900 text-zinc-400 hover:text-rose-400 group-hover:flex"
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

          {/* Minimal Bottom Configuration Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0e0e11] px-4 py-3">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Region
                </label>
                <select
                  value={region}
                  onChange={(e) => onChangeRegion(e.target.value)}
                  className="mt-1 rounded-md border border-white/10 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 outline-none focus:border-white/30"
                >
                  <option value="us-east-1">us-east-1</option>
                  <option value="us-west-2">us-west-2</option>
                  <option value="eu-west-1">eu-west-1</option>
                </select>
              </div>

              {primaryBedrock && (
                <div>
                  <label className="block text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Bedrock Model
                  </label>
                  <select
                    value={currentModel}
                    onChange={(e) => onChangePrimaryModel(e.target.value as LLMModelId)}
                    className="mt-1 rounded-md border border-white/10 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 outline-none focus:border-white/30"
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
                <div className="flex items-center justify-between gap-3 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  <span>Baseline Load</span>
                  <span className="font-mono text-zinc-200">{baseRps} RPS</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={60}
                  step={0.5}
                  value={baseRps}
                  onChange={(e) => onChangeBaseRps(parseFloat(e.target.value))}
                  className="mt-2 h-1 w-36 cursor-pointer accent-zinc-200"
                />
              </div>
            </div>

            <button
              onClick={onLaunch3D}
              className="flex items-center gap-2 rounded-lg bg-zinc-100 px-5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Launch 3D Simulation
            </button>
          </div>
        </main>
      </div>
    </div>
  );
};
