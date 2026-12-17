import React, { useEffect, useRef } from 'react';
import type {
  CityEdge,
  CityNode,
  NodeRuntimeState,
  NodeType,
  Packet,
  SimMetrics,
} from '../types/city';
import { LLM_MODELS, NODE_CATALOG } from '../engine/models';

interface IsometricCanvasProps {
  nodes: CityNode[];
  edges: CityEdge[];
  metrics: SimMetrics;
  isPlaying: boolean;
  selectedNodeId: string | null;
  placeModeType: NodeType | null;
  connectMode: boolean;
  connectSourceId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onMoveNode: (nodeId: string, gx: number, gy: number) => void;
  onPlaceNode: (gx: number, gy: number) => void;
  onConnectNodes: (fromId: string, toId: string) => void;
}

interface SmokeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  kind: 'smoke' | 'fire' | 'spark';
  color: string;
}

const GRID_COLS = 13;
const GRID_ROWS = 9;
const TILE_W = 86;
const TILE_H = 43;

function isoToScreen(gx: number, gy: number, originX: number, originY: number, zoom: number) {
  const x = (gx - gy) * (TILE_W / 2) * zoom + originX;
  const y = (gx + gy) * (TILE_H / 2) * zoom + originY;
  return { x, y };
}

function screenToIso(sx: number, sy: number, originX: number, originY: number, zoom: number) {
  const dx = (sx - originX) / zoom;
  const dy = (sy - originY) / zoom;
  const gx = (dx / (TILE_W / 2) + dy / (TILE_H / 2)) / 2;
  const gy = (dy / (TILE_H / 2) - dx / (TILE_W / 2)) / 2;
  return { gx, gy };
}

function shadeColor(hex: string, percent: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + percent));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + percent));
  const b = Math.min(255, Math.max(0, (num & 0xff) + percent));
  return `rgb(${r}, ${g}, ${b})`;
}

function formatMoney(cost: number): string {
  if (cost >= 1000) return `$${(cost / 1000).toFixed(1)}K/mo`;
  return `$${Math.round(cost)}/mo`;
}

export const IsometricCanvas: React.FC<IsometricCanvasProps> = ({
  nodes,
  edges,
  metrics,
  isPlaying,
  selectedNodeId,
  placeModeType,
  connectMode,
  connectSourceId,
  onSelectNode,
  onMoveNode,
  onPlaceNode,
  onConnectNodes,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Camera state in ref for 60fps smooth pan/zoom without React re-renders
  const camRef = useRef({
    panX: 0,
    panY: 0,
    zoom: 1.0,
    initialized: false,
  });

  // Live animation refs
  const packetsRef = useRef<Packet[]>([]);
  const particlesRef = useRef<SmokeParticle[]>([]);
  const nextPacketIdRef = useRef(1);
  const hoverGridRef = useRef<{ gx: number; gy: number } | null>(null);
  const hoverNodeIdRef = useRef<string | null>(null);
  const dragRef = useRef<{
    mode: 'none' | 'pan' | 'node';
    nodeId?: string;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  }>({ mode: 'none', startX: 0, startY: 0, origPanX: 0, origPanY: 0, moved: false });

  // Latest props in ref for animation loop
  const stateRef = useRef({
    nodes,
    edges,
    metrics,
    isPlaying,
    selectedNodeId,
    placeModeType,
    connectMode,
    connectSourceId,
  });
  stateRef.current = {
    nodes,
    edges,
    metrics,
    isPlaying,
    selectedNodeId,
    placeModeType,
    connectMode,
    connectSourceId,
  };

  // Helper to get centered origin
  const getOrigin = (width: number, height: number) => {
    const cam = camRef.current;
    // Center the 13x9 diamond cleanly in the viewport
    const cx = width * 0.48 + cam.panX;
    const cy = height * 0.24 + cam.panY;
    return { originX: cx, originY: cy, zoom: cam.zoom };
  };

  // Hit-test a node from screen coordinates
  const findNodeAt = (sx: number, sy: number, width: number, height: number): CityNode | null => {
    const { originX, originY, zoom } = getOrigin(width, height);
    const { nodes: curNodes } = stateRef.current;
    // Check front-to-back (highest gx + gy first)
    const sorted = [...curNodes].sort((a, b) => b.gx + b.gy - (a.gx + a.gy));
    for (const n of sorted) {
      const base = isoToScreen(n.gx, n.gy, originX, originY, zoom);
      const spec = NODE_CATALOG[n.type];
      const h = spec.height * zoom;
      const rx = 38 * zoom;
      const topY = base.y - h - 18 * zoom;
      const botY = base.y + 22 * zoom;
      if (Math.abs(sx - base.x) <= rx && sy >= topY && sy <= botY) {
        return n;
      }
    }
    return null;
  };

  // Pointer & Wheel interactions
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const getPos = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height };
    };

    const onMouseDown = (e: MouseEvent) => {
      const { x, y, w, h } = getPos(e);
      const hit = findNodeAt(x, y, w, h);

      if (stateRef.current.placeModeType) {
        const { originX, originY, zoom } = getOrigin(w, h);
        const { gx, gy } = screenToIso(x, y, originX, originY, zoom);
        const rx = Math.round(gx);
        const ry = Math.round(gy);
        if (rx >= 0 && rx < GRID_COLS && ry >= 0 && ry < GRID_ROWS) {
          onPlaceNode(rx, ry);
        }
        return;
      }

      if (stateRef.current.connectMode) {
        if (hit) {
          if (!stateRef.current.connectSourceId) {
            onSelectNode(hit.id);
          } else if (stateRef.current.connectSourceId !== hit.id) {
            onConnectNodes(stateRef.current.connectSourceId, hit.id);
          }
        }
        return;
      }

      if (hit) {
        dragRef.current = {
          mode: 'node',
          nodeId: hit.id,
          startX: x,
          startY: y,
          origPanX: camRef.current.panX,
          origPanY: camRef.current.panY,
          moved: false,
        };
        onSelectNode(hit.id);
      } else {
        dragRef.current = {
          mode: 'pan',
          startX: x,
          startY: y,
          origPanX: camRef.current.panX,
          origPanY: camRef.current.panY,
          moved: false,
        };
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const { x, y, w, h } = getPos(e);
      const { originX, originY, zoom } = getOrigin(w, h);
      const iso = screenToIso(x, y, originX, originY, zoom);
      const rx = Math.round(iso.gx);
      const ry = Math.round(iso.gy);
      hoverGridRef.current =
        rx >= 0 && rx < GRID_COLS && ry >= 0 && ry < GRID_ROWS ? { gx: rx, gy: ry } : null;

      const d = dragRef.current;
      if (d.mode === 'pan') {
        const dx = x - d.startX;
        const dy = y - d.startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
        camRef.current.panX = d.origPanX + dx;
        camRef.current.panY = d.origPanY + dy;
        canvas.style.cursor = 'grabbing';
        return;
      }
      if (d.mode === 'node' && d.nodeId) {
        const dx = x - d.startX;
        const dy = y - d.startY;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          d.moved = true;
          const clampedX = Math.max(0, Math.min(GRID_COLS - 1, rx));
          const clampedY = Math.max(0, Math.min(GRID_ROWS - 1, ry));
          onMoveNode(d.nodeId, clampedX, clampedY);
        }
        canvas.style.cursor = 'grabbing';
        return;
      }

      const hit = findNodeAt(x, y, w, h);
      hoverNodeIdRef.current = hit ? hit.id : null;
      if (stateRef.current.placeModeType) {
        canvas.style.cursor = 'crosshair';
      } else if (stateRef.current.connectMode) {
        canvas.style.cursor = hit ? 'pointer' : 'crosshair';
      } else {
        canvas.style.cursor = hit ? 'grab' : 'default';
      }
    };

    const onMouseUp = () => {
      const d = dragRef.current;
      if (d.mode === 'pan' && !d.moved) {
        onSelectNode(null);
      }
      dragRef.current.mode = 'none';
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.92 : 1.08;
      camRef.current.zoom = Math.max(0.55, Math.min(1.85, camRef.current.zoom * delta));
    };

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [onConnectNodes, onMoveNode, onPlaceNode, onSelectNode]);

  // Main 60 FPS isometric draw loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let lastTime = performance.now();
    let spawnAccumulator = 0;

    const drawIsoPrism = (
      cx: number,
      cy: number,
      w: number,
      d: number,
      h: number,
      topColor: string,
      leftColor: string,
      rightColor: string,
      strokeColor?: string
    ) => {
      const hw = w / 2;
      const hd = d / 2;

      // Top face
      ctx.beginPath();
      ctx.moveTo(cx, cy - h - hd);
      ctx.lineTo(cx + hw, cy - h);
      ctx.lineTo(cx, cy - h + hd);
      ctx.lineTo(cx - hw, cy - h);
      ctx.closePath();
      ctx.fillStyle = topColor;
      ctx.fill();
      if (strokeColor) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Left face
      ctx.beginPath();
      ctx.moveTo(cx - hw, cy - h);
      ctx.lineTo(cx, cy - h + hd);
      ctx.lineTo(cx, cy + hd);
      ctx.lineTo(cx - hw, cy);
      ctx.closePath();
      ctx.fillStyle = leftColor;
      ctx.fill();
      if (strokeColor) ctx.stroke();

      // Right face
      ctx.beginPath();
      ctx.moveTo(cx + hw, cy - h);
      ctx.lineTo(cx, cy - h + hd);
      ctx.lineTo(cx, cy + hd);
      ctx.lineTo(cx + hw, cy);
      ctx.closePath();
      ctx.fillStyle = rightColor;
      ctx.fill();
      if (strokeColor) ctx.stroke();
    };

    const drawBuilding = (
      node: CityNode,
      runtime: NodeRuntimeState | undefined,
      originX: number,
      originY: number,
      zoom: number,
      time: number,
      isSelected: boolean,
      isHovered: boolean,
      isConnectSrc: boolean
    ) => {
      const { x, y } = isoToScreen(node.gx, node.gy, originX, originY, zoom);
      const spec = NODE_CATALOG[node.type];
      const status = runtime?.status ?? 'healthy';

      // Determine primary accent color (LLM nodes use model-specific color)
      let baseColor = spec.color;
      let roofColor = spec.roofColor;
      if ((node.type === 'llm' || node.type === 'fallback') && node.config.model) {
        baseColor = LLM_MODELS[node.config.model].accentColor;
        roofColor = shadeColor(baseColor, 35);
      }

      if (status === 'offline') {
        baseColor = '#334155';
        roofColor = '#475569';
      } else if (status === 'standby') {
        baseColor = '#1e3a3a';
        roofColor = '#2dd4bf';
      }

      const w = 54 * zoom;
      const d = 27 * zoom;
      const h = spec.height * zoom;
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.004 + node.gx);

      // Ground tile highlight / shadow
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, y - (TILE_H / 2) * zoom * 0.92);
      ctx.lineTo(x + (TILE_W / 2) * zoom * 0.92, y);
      ctx.lineTo(x, y + (TILE_H / 2) * zoom * 0.92);
      ctx.lineTo(x - (TILE_W / 2) * zoom * 0.92, y);
      ctx.closePath();

      if (isSelected || isConnectSrc) {
        ctx.fillStyle = isConnectSrc ? 'rgba(56, 189, 248, 0.28)' : 'rgba(56, 189, 248, 0.22)';
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2 * zoom;
        ctx.stroke();
      } else if (status === 'critical') {
        ctx.fillStyle = `rgba(239, 68, 68, ${0.18 + pulse * 0.18})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
        ctx.lineWidth = 1.5 * zoom;
        ctx.stroke();
      } else if (status === 'warning') {
        ctx.fillStyle = `rgba(245, 158, 11, ${0.12 + pulse * 0.1})`;
        ctx.fill();
      } else if (isHovered) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
        ctx.fill();
      }

      // Soft cast shadow
      ctx.beginPath();
      ctx.ellipse(x + 10 * zoom, y + 6 * zoom, 30 * zoom, 14 * zoom, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.fill();

      const leftFace = shadeColor(baseColor, -42);
      const rightFace = shadeColor(baseColor, -70);
      const edgeStroke = isSelected ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.14)';

      // Bespoke isometric geometry per node type
      if (node.type === 'llm' || node.type === 'fallback') {
        // Pedestal base
        drawIsoPrism(x, y, w * 1.05, d * 1.05, 12 * zoom, '#1e293b', '#0f172a', '#020617', 'rgba(148,163,184,0.2)');
        // Tall central AI monolith
        drawIsoPrism(x, y - 10 * zoom, w * 0.78, d * 0.78, h, roofColor, leftFace, rightFace, edgeStroke);
        // Glowing vertical energy strips
        if (status !== 'offline') {
          ctx.strokeStyle = status === 'critical' ? '#ef4444' : roofColor;
          ctx.lineWidth = 2.2 * zoom;
          ctx.globalAlpha = 0.65 + pulse * 0.35;
          ctx.beginPath();
          ctx.moveTo(x - 10 * zoom, y - 14 * zoom);
          ctx.lineTo(x - 10 * zoom, y - h - 4 * zoom);
          ctx.moveTo(x + 10 * zoom, y - 14 * zoom);
          ctx.lineTo(x + 10 * zoom, y - h - 4 * zoom);
          ctx.stroke();
          ctx.globalAlpha = 1;

          // Floating neural diamond crown
          const crownY = y - h - 22 * zoom + Math.sin(time * 0.005) * 3 * zoom;
          ctx.beginPath();
          ctx.moveTo(x, crownY - 9 * zoom);
          ctx.lineTo(x + 9 * zoom, crownY);
          ctx.lineTo(x, crownY + 9 * zoom);
          ctx.lineTo(x - 9 * zoom, crownY);
          ctx.closePath();
          ctx.fillStyle = status === 'critical' ? '#f87171' : roofColor;
          ctx.shadowColor = status === 'critical' ? '#ef4444' : baseColor;
          ctx.shadowBlur = 14 * zoom;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      } else if (node.type === 'agent') {
        // Multi-tiered neural spire
        drawIsoPrism(x, y, w * 0.96, d * 0.96, h * 0.45, '#3b0764', '#2e1065', '#1e1b4b', edgeStroke);
        drawIsoPrism(x, y - h * 0.45, w * 0.66, d * 0.66, h * 0.55, roofColor, leftFace, rightFace, edgeStroke);
        // Rotating orbital ring
        if (status !== 'offline') {
          ctx.strokeStyle = '#e879f9';
          ctx.lineWidth = 1.8 * zoom;
          ctx.beginPath();
          ctx.ellipse(x, y - h - 4 * zoom, 22 * zoom, 9 * zoom, Math.sin(time * 0.002) * 0.2, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (node.type === 'cache') {
        // Crystalline glowing cube
        drawIsoPrism(x, y, w * 0.88, d * 0.88, h, roofColor, leftFace, rightFace, 'rgba(34,211,238,0.55)');
        // Inner cyan core glow
        if (status !== 'offline') {
          ctx.fillStyle = `rgba(34, 211, 238, ${0.25 + pulse * 0.25})`;
          ctx.beginPath();
          ctx.arc(x, y - h * 0.55, 11 * zoom, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (node.type === 'guardrail') {
        // Shielded firewall gate
        drawIsoPrism(x, y, w * 0.95, d * 0.72, h, roofColor, leftFace, rightFace, 'rgba(244,114,182,0.5)');
        // Glowing laser shield lines
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 1.6 * zoom;
        for (let i = 1; i <= 3; i++) {
          const ly = y - (h * i) / 4;
          ctx.beginPath();
          ctx.moveTo(x - 18 * zoom, ly);
          ctx.lineTo(x, ly + 8 * zoom);
          ctx.stroke();
        }
      } else if (node.type === 'vectordb' || node.type === 'database') {
        // Stacked twin data bunker layers
        const layers = node.type === 'vectordb' ? 3 : 2;
        const lh = (h - 6 * zoom) / layers;
        for (let i = 0; i < layers; i++) {
          const ly = y - i * (lh + 3 * zoom);
          drawIsoPrism(x, ly, w * 0.9, d * 0.9, lh, roofColor, leftFace, rightFace, edgeStroke);
        }
      } else if (node.type === 'users') {
        // Glowing traffic city gate / portal
        drawIsoPrism(x, y, w * 0.92, d * 0.92, 10 * zoom, '#0284c7', '#0369a1', '#0c4a6e', '#38bdf8');
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 + pulse * 0.5})`;
        ctx.lineWidth = 2.2 * zoom;
        ctx.beginPath();
        ctx.ellipse(x, y - 22 * zoom, 18 * zoom, 10 * zoom, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x, y - 22 * zoom, 10 * zoom, 5 * zoom, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Standard architectural server tower (CDN, API GW, Compute)
        drawIsoPrism(x, y, w * 0.92, d * 0.92, h, roofColor, leftFace, rightFace, edgeStroke);
        // Window / server LED dots
        if (status !== 'offline') {
          const rows = Math.max(2, Math.floor(h / (14 * zoom)));
          for (let r = 0; r < rows; r++) {
            const wy = y - 10 * zoom - r * 11 * zoom;
            const blink = Math.sin(time * 0.008 + r * 2.1 + node.gx) > 0;
            ctx.fillStyle = status === 'critical' ? '#ef4444' : blink ? '#e0f2fe' : 'rgba(255,255,255,0.22)';
            ctx.fillRect(x - 16 * zoom, wy, 4 * zoom, 2.5 * zoom);
            ctx.fillRect(x - 8 * zoom, wy + 3 * zoom, 4 * zoom, 2.5 * zoom);
          }
        }
      }

      // Utilization bar on top of building
      if (runtime && node.type !== 'users' && status !== 'offline') {
        const barW = 46 * zoom;
        const barH = 4.5 * zoom;
        const bx = x - barW / 2;
        const by = y - h - (node.type === 'llm' || node.type === 'fallback' ? 38 : 16) * zoom;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(bx, by, barW, barH);
        const pct = Math.min(1, runtime.utilization);
        ctx.fillStyle =
          status === 'critical'
            ? '#ef4444'
            : status === 'warning'
              ? '#f59e0b'
              : status === 'standby'
                ? '#475569'
                : '#22d3ee';
        ctx.fillRect(bx, by, barW * pct, barH);
      }

      ctx.restore();
    };

    const drawBuildingOverlay = (
      node: CityNode,
      runtime: NodeRuntimeState | undefined,
      originX: number,
      originY: number,
      zoom: number,
      isSelected: boolean
    ) => {
      const { x, y } = isoToScreen(node.gx, node.gy, originX, originY, zoom);
      const spec = NODE_CATALOG[node.type];
      const h = spec.height * zoom;
      const status = runtime?.status ?? 'healthy';

      ctx.save();
      // Alert pill (429 / OFFLINE / FAILOVER)
      let alertText: string | null = null;
      let alertBg = '#ef4444';
      if (status === 'offline') {
        alertText = 'OFFLINE';
        alertBg = '#dc2626';
      } else if (runtime && runtime.throttledRate > 0.08) {
        alertText = `429 THROTTLED ${Math.round(runtime.throttledRate * 100)}%`;
        alertBg = '#ef4444';
      } else if (runtime && runtime.status === 'critical') {
        alertText = `OVERLOADED ${Math.round(runtime.utilization * 100)}%`;
        alertBg = '#ef4444';
      } else if (node.type === 'fallback' && runtime && runtime.rps > 0.3) {
        alertText = 'FAILOVER ACTIVE';
        alertBg = '#059669';
      } else if (node.type === 'cache' && runtime && runtime.cacheHitRate >= 0.6) {
        alertText = `${Math.round(runtime.cacheHitRate * 100)}% CACHE HIT`;
        alertBg = '#0891b2';
      }

      if (alertText) {
        ctx.font = `700 ${Math.max(9, 10 * zoom)}px Inter, sans-serif`;
        const tw = ctx.measureText(alertText).width + 12 * zoom;
        const pillY = y - h - (node.type === 'llm' || node.type === 'fallback' ? 58 : 35) * zoom;
        ctx.fillStyle = alertBg;
        ctx.beginPath();
        ctx.roundRect(x - tw / 2, pillY, tw, 17 * zoom, 5 * zoom);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(alertText, x, pillY + 8.5 * zoom);
      }

      // Ground label + live cost badge (rendered in foreground overlay pass so never occluded)
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = `600 ${Math.max(10, 11 * zoom)}px Inter, sans-serif`;
      const labelY = y + 18 * zoom;
      const labelW = ctx.measureText(node.label).width + 12 * zoom;
      ctx.fillStyle = 'rgba(7, 11, 20, 0.88)';
      ctx.beginPath();
      ctx.roundRect(x - labelW / 2, labelY - 2 * zoom, labelW, 17 * zoom, 4 * zoom);
      ctx.fill();
      ctx.fillStyle = isSelected ? '#38bdf8' : '#e2e8f0';
      ctx.fillText(node.label, x, labelY + 1 * zoom);

      if (runtime && runtime.monthlyCost > 0) {
        ctx.font = `600 ${Math.max(9, 10 * zoom)}px ui-monospace, monospace`;
        const costStr = formatMoney(runtime.monthlyCost);
        const cw = ctx.measureText(costStr).width + 8 * zoom;
        ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
        ctx.beginPath();
        ctx.roundRect(x - cw / 2, labelY + 15 * zoom, cw, 13 * zoom, 3 * zoom);
        ctx.fill();
        ctx.fillStyle = runtime.monthlyCost > 5000 ? '#fbbf24' : '#94a3b8';
        ctx.fillText(costStr, x, labelY + 16 * zoom);
      }

      ctx.restore();
    };

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const width = rect.width;
      const height = rect.height;

      // Deep architectural night-sky gradient background
      const bg = ctx.createRadialGradient(width * 0.5, height * 0.4, 40, width * 0.5, height * 0.5, width * 0.8);
      bg.addColorStop(0, '#0f172a');
      bg.addColorStop(0.6, '#070b14');
      bg.addColorStop(1, '#03060c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const { originX, originY, zoom } = getOrigin(width, height);
      const {
        nodes: curNodes,
        edges: curEdges,
        metrics: curMetrics,
        isPlaying: playing,
        selectedNodeId: selId,
        placeModeType: placeType,
        connectSourceId: connSrc,
      } = stateRef.current;

      const nodeMap = new Map(curNodes.map((n) => [n.id, n]));

      // 1. Draw Isometric City Baseplate & Grid
      const topCorner = isoToScreen(-0.5, -0.5, originX, originY, zoom);
      const rightCorner = isoToScreen(GRID_COLS - 0.5, -0.5, originX, originY, zoom);
      const botCorner = isoToScreen(GRID_COLS - 0.5, GRID_ROWS - 0.5, originX, originY, zoom);
      const leftCorner = isoToScreen(-0.5, GRID_ROWS - 0.5, originX, originY, zoom);

      // Thick slab sides for 2.5D SimCity island feel
      const slabH = 14 * zoom;
      ctx.beginPath();
      ctx.moveTo(leftCorner.x, leftCorner.y);
      ctx.lineTo(botCorner.x, botCorner.y);
      ctx.lineTo(botCorner.x, botCorner.y + slabH);
      ctx.lineTo(leftCorner.x, leftCorner.y + slabH);
      ctx.closePath();
      ctx.fillStyle = '#0b1222';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(rightCorner.x, rightCorner.y);
      ctx.lineTo(botCorner.x, botCorner.y);
      ctx.lineTo(botCorner.x, botCorner.y + slabH);
      ctx.lineTo(rightCorner.x, rightCorner.y + slabH);
      ctx.closePath();
      ctx.fillStyle = '#070c18';
      ctx.fill();

      // Baseplate top surface
      ctx.beginPath();
      ctx.moveTo(topCorner.x, topCorner.y);
      ctx.lineTo(rightCorner.x, rightCorner.y);
      ctx.lineTo(botCorner.x, botCorner.y);
      ctx.lineTo(leftCorner.x, leftCorner.y);
      ctx.closePath();
      ctx.fillStyle = '#0c1324';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Grid lines
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= GRID_COLS; gx++) {
        const a = isoToScreen(gx - 0.5, -0.5, originX, originY, zoom);
        const b = isoToScreen(gx - 0.5, GRID_ROWS - 0.5, originX, originY, zoom);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      for (let gy = 0; gy <= GRID_ROWS; gy++) {
        const a = isoToScreen(-0.5, gy - 0.5, originX, originY, zoom);
        const b = isoToScreen(GRID_COLS - 0.5, gy - 0.5, originX, originY, zoom);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Hover tile preview in Place Mode
      if (placeType && hoverGridRef.current) {
        const { gx, gy } = hoverGridRef.current;
        const p = isoToScreen(gx, gy, originX, originY, zoom);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - (TILE_H / 2) * zoom);
        ctx.lineTo(p.x + (TILE_W / 2) * zoom, p.y);
        ctx.lineTo(p.x, p.y + (TILE_H / 2) * zoom);
        ctx.lineTo(p.x - (TILE_W / 2) * zoom, p.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 2. Draw Isometric Data Roads (Edges)
      for (const edge of curEdges) {
        const src = nodeMap.get(edge.from);
        const dst = nodeMap.get(edge.to);
        if (!src || !dst) continue;

        const p1 = isoToScreen(src.gx, src.gy, originX, originY, zoom);
        const p2 = isoToScreen(dst.gx, dst.gy, originX, originY, zoom);
        const dstState = curMetrics.nodeStates[dst.id];
        const srcState = curMetrics.nodeStates[src.id];

        const isFailoverActive =
          edge.kind === 'fallback' && dstState && dstState.rps > 0.5;
        const isHot = srcState && srcState.status === 'critical';

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);

        if (edge.kind === 'fallback') {
          ctx.setLineDash([6 * zoom, 5 * zoom]);
          ctx.strokeStyle = isFailoverActive
            ? 'rgba(16, 185, 129, 0.9)'
            : 'rgba(100, 116, 139, 0.35)';
          ctx.lineWidth = (isFailoverActive ? 3.5 : 2) * zoom;
        } else if (edge.kind === 'rag') {
          ctx.strokeStyle = 'rgba(20, 184, 166, 0.55)';
          ctx.lineWidth = 2.6 * zoom;
        } else if (edge.kind === 'audit') {
          ctx.setLineDash([3 * zoom, 4 * zoom]);
          ctx.strokeStyle = 'rgba(96, 165, 250, 0.42)';
          ctx.lineWidth = 2 * zoom;
        } else {
          ctx.strokeStyle = isHot
            ? 'rgba(239, 68, 68, 0.7)'
            : 'rgba(56, 189, 248, 0.48)';
          ctx.lineWidth = 3.2 * zoom;
        }
        ctx.stroke();

        // Glowing center conduit line
        ctx.setLineDash([]);
        ctx.strokeStyle =
          edge.kind === 'fallback' && isFailoverActive
            ? 'rgba(52, 211, 153, 0.7)'
            : 'rgba(186, 230, 253, 0.16)';
        ctx.lineWidth = 1 * zoom;
        ctx.stroke();
        ctx.restore();
      }

      // 3. Spawn & Update Animated Traffic Packets
      if (playing) {
        spawnAccumulator += dt * Math.min(28, 6 + curMetrics.totalRps * 0.12);
        while (spawnAccumulator >= 1) {
          spawnAccumulator -= 1;
          for (const edge of curEdges) {
            const src = nodeMap.get(edge.from);
            const dst = nodeMap.get(edge.to);
            if (!src || !dst) continue;
            const srcState = curMetrics.nodeStates[src.id];
            const dstState = curMetrics.nodeStates[dst.id];

            if (edge.kind === 'fallback') {
              if (!dstState || dstState.rps < 0.5) continue;
            } else if (!srcState || srcState.status === 'offline' || srcState.rps < 0.2) {
              continue;
            }

            if (Math.random() > 0.55) continue;

            let kind: Packet['kind'] = 'normal';
            if (edge.kind === 'fallback') {
              kind = 'failover';
            } else if (dstState && (dstState.throttledRate > 0.15 || dstState.errorRate > 0.25)) {
              kind = Math.random() < 0.55 ? 'error' : 'token';
            } else if (dst.type === 'llm') {
              kind = 'token';
            } else if (src.type === 'cache' && srcState.cacheHitRate > 0.5 && Math.random() < 0.35) {
              kind = 'cache-hit';
            }

            packetsRef.current.push({
              id: nextPacketIdRef.current++,
              edgeId: edge.id,
              fromId: edge.from,
              toId: edge.to,
              progress: 0,
              speed: 0.45 + Math.random() * 0.45,
              kind,
            });
          }
        }
        // Cap packets for consistent 60 FPS
        if (packetsRef.current.length > 260) {
          packetsRef.current.splice(0, packetsRef.current.length - 260);
        }
      }

      // Update & draw packets
      const nextPackets: Packet[] = [];
      for (const pkt of packetsRef.current) {
        if (playing) pkt.progress += dt * pkt.speed;
        if (pkt.progress >= 1) continue;
        nextPackets.push(pkt);

        const src = nodeMap.get(pkt.fromId);
        const dst = nodeMap.get(pkt.toId);
        if (!src || !dst) continue;

        const p1 = isoToScreen(src.gx, src.gy, originX, originY, zoom);
        const p2 = isoToScreen(dst.gx, dst.gy, originX, originY, zoom);
        const px = p1.x + (p2.x - p1.x) * pkt.progress;
        const py = p1.y + (p2.y - p1.y) * pkt.progress - 3 * zoom;

        const colorMap: Record<Packet['kind'], string> = {
          normal: '#38bdf8',
          token: '#fbbf24',
          'cache-hit': '#22d3ee',
          error: '#ef4444',
          blocked: '#f472b6',
          failover: '#34d399',
        };
        const col = colorMap[pkt.kind];

        ctx.save();
        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 10 * zoom;
        ctx.beginPath();
        ctx.arc(px, py, (pkt.kind === 'token' ? 3.8 : 3.2) * zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      packetsRef.current = nextPackets;

      // 4. Draw Buildings sorted back-to-front (painter's algorithm)
      const sortedNodes = [...curNodes].sort((a, b) => a.gx + a.gy - (b.gx + b.gy));
      for (const node of sortedNodes) {
        const runtime = curMetrics.nodeStates[node.id];
        drawBuilding(
          node,
          runtime,
          originX,
          originY,
          zoom,
          now,
          selId === node.id,
          hoverNodeIdRef.current === node.id,
          connSrc === node.id
        );

        // Spawn fire/smoke on overloaded/throttled buildings, or cyan sparks on hot cache
        if (playing && runtime) {
          const pos = isoToScreen(node.gx, node.gy, originX, originY, zoom);
          const h = NODE_CATALOG[node.type].height * zoom;
          if (runtime.status === 'critical' && Math.random() < 0.35) {
            particlesRef.current.push({
              x: pos.x + (Math.random() - 0.5) * 20 * zoom,
              y: pos.y - h - 4 * zoom,
              vx: (Math.random() - 0.5) * 12,
              vy: -24 - Math.random() * 26,
              life: 0,
              maxLife: 0.9 + Math.random() * 0.7,
              size: (4 + Math.random() * 5) * zoom,
              kind: Math.random() < 0.45 ? 'fire' : 'smoke',
              color: Math.random() < 0.5 ? '#ef4444' : '#f97316',
            });
          } else if (node.type === 'cache' && runtime.cacheHitRate >= 0.6 && Math.random() < 0.14) {
            particlesRef.current.push({
              x: pos.x + (Math.random() - 0.5) * 18 * zoom,
              y: pos.y - h,
              vx: (Math.random() - 0.5) * 10,
              vy: -22 - Math.random() * 14,
              life: 0,
              maxLife: 0.7,
              size: 2.5 * zoom,
              kind: 'spark',
              color: '#22d3ee',
            });
          }
        }
      }

      // 5. Update & draw smoke / fire / spark particles
      const nextParticles: SmokeParticle[] = [];
      for (const pt of particlesRef.current) {
        if (playing) {
          pt.life += dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
        }
        if (pt.life >= pt.maxLife) continue;
        nextParticles.push(pt);

        const alpha = 1 - pt.life / pt.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha * (pt.kind === 'smoke' ? 0.5 : 0.9);
        ctx.fillStyle = pt.kind === 'smoke' ? '#475569' : pt.color;
        if (pt.kind !== 'smoke') {
          ctx.shadowColor = pt.color;
          ctx.shadowBlur = 8;
        }
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (pt.kind === 'smoke' ? 1 + pt.life * 0.9 : 1 - pt.life * 0.4), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      particlesRef.current = nextParticles;

      // 6. Final overlay pass: building labels, costs, and urgent alert pills (never clipped by geometry)
      for (const node of sortedNodes) {
        drawBuildingOverlay(
          node,
          curMetrics.nodeStates[node.id],
          originX,
          originY,
          zoom,
          selId === node.id
        );
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="block w-full h-full select-none"
    />
  );
};
