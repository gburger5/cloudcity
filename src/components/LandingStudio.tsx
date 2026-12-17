import React, { useState } from 'react';
import {
  ArrowRight,
  Cpu,
  GripVertical,
  Laptop,
  Layers,
  Play,
  Sparkles,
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
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#040812] text-slate-100">
      {/* Subtle Architectural Radial Glow Background */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.12),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(16,185,129,0.08),_transparent_50%)]" />

      {/* Top Navigation */}
      <header className="relative z-10 flex items-center justify-between border-b border-slate-800/80 bg-slate-950/70 px-6 py-3.5 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 shadow-lg shadow-sky-500/25">
            <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="currentColor">
              <polygon points="12,2 22,8 12,14 2,8" opacity="0.95" />
              <polygon points="2,8 12,14 12,22 2,16" opacity="0.7" />
              <polygon points="22,8 12,14 12,22 22,16" opacity="0.5" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-white">CloudCity</h1>
              <span className="flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <Laptop className="h-3 w-3" />
                100% Local · $0 Backend
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              3D AWS &amp; Bedrock Architecture Simulator — runs entirely on your machine
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onOpenImport}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/60 hover:text-white"
          >
            <Upload className="h-3.5 w-3.5 text-sky-400" />
            Import Terraform / CDK / AWS Scan
          </button>
          <button
            onClick={onLaunch3D}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-blue-500 px-5 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-sky-500/25 transition hover:from-sky-300 hover:to-blue-400"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Launch 3D City
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="relative z-10 flex flex-1 overflow-hidden">
        {/* Left Sidebar: Starter Blueprints + Draggable AWS Services */}
        <aside className="flex w-80 shrink-0 flex-col overflow-y-auto border-r border-slate-800/80 bg-slate-950/60 p-4 backdrop-blur-md">
          <div className="mb-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Layers className="h-3.5 w-3.5 text-sky-400" />
                AWS Reference Blueprints
              </span>
              <button
                onClick={onClearBoard}
                className="text-[11px] font-medium text-slate-500 hover:text-rose-400"
              >
                Clear grid
              </button>
            </div>
            <div className="space-y-1.5">
              {blueprints.map((bp) => {
                const active = bp.id === activeBlueprintId;
                return (
                  <button
                    key={bp.id}
                    onClick={() => onSelectBlueprint(bp.id)}
                    className={`w-full rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-sky-400/70 bg-sky-500/15 shadow-inner'
                        : 'border-slate-800/90 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{bp.name}</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-sky-300">
                        {bp.badge}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-slate-400">
                      {bp.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Drag-and-Drop AWS Service Palette */}
          <div className="flex-1 space-y-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              Drag AWS Services Onto Grid
            </div>

            {CATEGORIES.map((cat) => {
              const items = Object.values(AWS_SERVICE_CATALOG).filter(
                (item) => item.category === cat && item.type !== 'users'
              );
              return (
                <div key={cat}>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {cat}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {items.map((svc) => (
                      <div
                        key={svc.type}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/cloudcity-service-type', svc.type);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        className="group flex cursor-grab items-center justify-between rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 py-2 transition hover:border-sky-400/60 hover:bg-slate-900 active:cursor-grabbing"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm shadow-sm"
                            style={{ backgroundColor: svc.color }}
                          />
                          <div>
                            <div className="text-xs font-semibold text-slate-100">{svc.label}</div>
                            <div className="text-[10px] text-slate-400">{svc.shortDesc}</div>
                          </div>
                        </div>
                        <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-600 group-hover:text-slate-300" />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right / Main Interactive Drag-and-Drop Architecture Canvas */}
        <main className="flex flex-1 flex-col overflow-hidden p-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white">
                Architect Your AWS Stack — Then Stress-Test It in 3D
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Drag real AWS services onto the blueprint grid, reposition nodes, tune Bedrock model
                &amp; load parameters, then launch the live 360° WebGL simulation.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 font-mono text-sky-300">
                {nodes.length} AWS Resources
              </span>
              <span className="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 font-mono text-emerald-300">
                {edges.length} Data Links
              </span>
            </div>
          </div>

          {/* Interactive 13x9 Drag-and-Drop Blueprint Board */}
          <div className="relative flex-1 overflow-hidden rounded-2xl border border-slate-800 bg-[#070d1b]/90 p-3 shadow-2xl">
            {/* SVG Edges Overlay */}
            <svg className="pointer-events-none absolute inset-3 h-[calc(100%-24px)] w-[calc(100%-24px)]">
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
                    stroke={
                      edge.kind === 'fallback'
                        ? '#10b981'
                        : edge.kind === 'rag'
                          ? '#14b8a6'
                          : '#38bdf8'
                    }
                    strokeWidth={edge.kind === 'fallback' ? 1.5 : 2}
                    strokeDasharray={edge.kind === 'fallback' ? '5 4' : undefined}
                    strokeOpacity={0.45}
                  />
                );
              })}
            </svg>

            {/* 13x9 Drop Grid */}
            <div
              className="relative grid h-full w-full gap-1"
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
                          ? 'border-sky-400 bg-sky-500/20'
                          : occupant
                            ? 'border-transparent'
                            : 'border-slate-800/40 bg-slate-900/20 hover:border-slate-700/60'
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
                          className={`group relative flex h-full w-full cursor-grab flex-col items-center justify-center rounded-xl border px-1.5 py-1 text-center shadow-lg transition active:cursor-grabbing ${
                            draggingNodeId === occupant.id
                              ? 'opacity-40'
                              : 'border-slate-700/80 bg-slate-900/95 hover:border-sky-400/70'
                          }`}
                          style={{
                            boxShadow: `0 0 18px ${spec.color}22`,
                          }}
                        >
                          <span
                            className="mb-1 h-2 w-6 rounded-full"
                            style={{ backgroundColor: spec.color }}
                          />
                          <span className="line-clamp-2 text-[10px] font-bold leading-tight text-slate-100">
                            {occupant.label}
                          </span>
                          {occupant.type !== 'users' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteNode(occupant.id);
                              }}
                              className="absolute -top-1.5 -right-1.5 hidden h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-white shadow group-hover:flex"
                              title="Remove service"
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

          {/* Bottom Customization Strip */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/85 px-5 py-3.5 backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-5">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  AWS Region
                </label>
                <select
                  value={region}
                  onChange={(e) => onChangeRegion(e.target.value)}
                  className="mt-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white outline-none focus:border-sky-400"
                >
                  <option value="us-east-1">us-east-1 (N. Virginia)</option>
                  <option value="us-west-2">us-west-2 (Oregon)</option>
                  <option value="eu-west-1">eu-west-1 (Ireland)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Primary Bedrock Model
                </label>
                <select
                  value={currentModel}
                  onChange={(e) => onChangePrimaryModel(e.target.value as LLMModelId)}
                  className="mt-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-amber-300 outline-none focus:border-amber-400"
                >
                  {Object.values(BEDROCK_MODELS).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (${m.inputPer1M}/${m.outputPer1M} per 1M)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Baseline Traffic</span>
                  <span className="font-mono text-sky-300">{baseRps} RPS</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={40}
                  step={0.5}
                  value={baseRps}
                  onChange={(e) => onChangeBaseRps(parseFloat(e.target.value))}
                  className="mt-2 h-1.5 w-36 cursor-pointer accent-sky-400"
                />
              </div>
            </div>

            <button
              onClick={onLaunch3D}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 via-blue-500 to-indigo-500 px-6 py-2.5 text-sm font-bold text-slate-950 shadow-xl shadow-sky-500/25 transition hover:brightness-110"
            >
              <Cpu className="h-4 w-4" />
              Launch 3D Simulation
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </main>
      </div>
    </div>
  );
};
