import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BLUEPRINTS } from './engine/blueprints';
import { NODE_CATALOG } from './engine/models';
import { evaluateCitySimulation } from './engine/simulator';
import type {
  Blueprint,
  ChaosState,
  CityEdge,
  CityNode,
  NodeType,
  SimEvent,
} from './types/city';
import { IsometricCanvas } from './components/IsometricCanvas';
import { TopHud } from './components/TopHud';
import { ChaosToolbar } from './components/ChaosToolbar';
import { InspectorPanel } from './components/InspectorPanel';
import { ImportModal } from './components/ImportModal';

const DEFAULT_CHAOS: ChaosState = {
  trafficMultiplier: 1.0,
  quotaStorm: false,
  primaryOutage: false,
  semanticCacheBoost: false,
  smartRouterBoost: false,
  promptInjectionWave: false,
};

function nowStamp(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function App() {
  const [activeBlueprintId, setActiveBlueprintId] = useState(BLUEPRINTS[0].id);
  const [activeBlueprintName, setActiveBlueprintName] = useState(BLUEPRINTS[0].name);
  const [baseRps, setBaseRps] = useState(BLUEPRINTS[0].baseRps);
  const [nodes, setNodes] = useState<CityNode[]>(BLUEPRINTS[0].nodes);
  const [edges, setEdges] = useState<CityEdge[]>(BLUEPRINTS[0].edges);
  const [chaos, setChaos] = useState<ChaosState>(DEFAULT_CHAOS);
  const [isPlaying, setIsPlaying] = useState(true);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [placeModeType, setPlaceModeType] = useState<NodeType | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<'import' | 'export' | null>(null);

  const [events, setEvents] = useState<SimEvent[]>([
    {
      id: 'init-1',
      timestamp: nowStamp(),
      severity: 'info',
      message: 'CloudCity live. Try "10x Spike" or "429 Quota Storm" below!',
    },
  ]);

  const pushEvent = useCallback((severity: SimEvent['severity'], message: string) => {
    setEvents((prev) => [
      { id: `${Date.now()}-${Math.random()}`, timestamp: nowStamp(), severity, message },
      ...prev.slice(0, 24),
    ]);
  }, []);

  const metrics = useMemo(
    () => evaluateCitySimulation(nodes, edges, baseRps, chaos),
    [nodes, edges, baseRps, chaos]
  );

  // Emit smart architect advisory alerts when chaos or bottlenecks change
  const prevAlertRef = useRef<string>('');
  useEffect(() => {
    let key = 'ok';
    if (chaos.primaryOutage) {
      key = 'outage';
      if (prevAlertRef.current !== key) {
        pushEvent(
          'critical',
          'us-east-1 primary outage! Traffic rerouting automatically to cross-region failover.'
        );
      }
    } else if (metrics.throttleRate > 0.12) {
      key = '429';
      if (prevAlertRef.current !== key) {
        pushEvent(
          'critical',
          `LLM 429 rate-limit storm (${Math.round(metrics.throttleRate * 100)}%). Enable Prompt Cache or Smart Router!`
        );
      }
    } else if (chaos.semanticCacheBoost && metrics.monthlySavings > 500) {
      key = 'cache-win';
      if (prevAlertRef.current !== key) {
        pushEvent(
          'success',
          `Prompt & Semantic Cache active — saving ~$${metrics.monthlySavings.toLocaleString()}/mo in LLM spend.`
        );
      }
    } else if (chaos.smartRouterBoost) {
      key = 'router-win';
      if (prevAlertRef.current !== key) {
        pushEvent(
          'success',
          'Smart Router enabled — offloading 65% of simple queries to fast/low-cost model tier.'
        );
      }
    }
    prevAlertRef.current = key;
  }, [chaos, metrics.throttleRate, metrics.monthlySavings, pushEvent]);

  const handleSelectBlueprint = useCallback(
    (id: string) => {
      const bp = BLUEPRINTS.find((b) => b.id === id);
      if (!bp) return;
      setActiveBlueprintId(bp.id);
      setActiveBlueprintName(bp.name);
      setBaseRps(bp.baseRps);
      setNodes(bp.nodes);
      setEdges(bp.edges);
      setChaos(DEFAULT_CHAOS);
      setSelectedNodeId(null);
      setPlaceModeType(null);
      setConnectMode(false);
      setConnectSourceId(null);
      pushEvent('info', `Loaded blueprint: ${bp.name}`);
    },
    [pushEvent]
  );

  const handleImportBlueprint = useCallback(
    (bp: Blueprint) => {
      setActiveBlueprintId(bp.id);
      setActiveBlueprintName(bp.name);
      setBaseRps(bp.baseRps);
      setNodes(bp.nodes);
      setEdges(bp.edges);
      setChaos(DEFAULT_CHAOS);
      setSelectedNodeId(null);
      pushEvent('success', `Imported "${bp.name}" (${bp.nodes.length} nodes, ${bp.edges.length} links).`);
    },
    [pushEvent]
  );

  const handleMoveNode = useCallback((nodeId: string, gx: number, gy: number) => {
    setNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, gx, gy } : n))
    );
  }, []);

  const handlePlaceNode = useCallback(
    (gx: number, gy: number) => {
      if (!placeModeType) return;
      const spec = NODE_CATALOG[placeModeType];
      const newNode: CityNode = {
        id: `node-${Date.now()}`,
        type: placeModeType,
        label: spec.label,
        sublabel: spec.shortDesc.split(' ')[0],
        gx,
        gy,
        config: { ...spec.defaultConfig },
      };
      setNodes((prev) => [...prev, newNode]);
      setSelectedNodeId(newNode.id);
      setPlaceModeType(null);
      pushEvent('info', `Placed ${spec.label} at (${gx}, ${gy}). Use "Wire" to connect it.`);
    },
    [placeModeType, pushEvent]
  );

  const handleSelectNode = useCallback(
    (nodeId: string | null) => {
      if (connectMode) {
        setConnectSourceId(nodeId);
        return;
      }
      setSelectedNodeId(nodeId);
    },
    [connectMode]
  );

  const handleConnectNodes = useCallback(
    (fromId: string, toId: string) => {
      setEdges((prev) => {
        if (prev.some((e) => e.from === fromId && e.to === toId)) return prev;
        const target = nodes.find((n) => n.id === toId);
        return [
          ...prev,
          {
            id: `edge-${Date.now()}`,
            from: fromId,
            to: toId,
            kind:
              target?.type === 'fallback'
                ? 'fallback'
                : target?.type === 'vectordb'
                  ? 'rag'
                  : 'primary',
          },
        ];
      });
      setConnectSourceId(null);
      setConnectMode(false);
      pushEvent('success', 'Wired new live data road between nodes.');
    },
    [nodes, pushEvent]
  );

  const handleUpdateNode = useCallback(
    (nodeId: string, updater: (node: CityNode) => CityNode) => {
      setNodes((prev) => prev.map((n) => (n.id === nodeId ? updater(n) : n)));
    },
    []
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      setNodes((prev) => prev.filter((n) => n.id !== nodeId));
      setEdges((prev) => prev.filter((e) => e.from !== nodeId && e.to !== nodeId));
      setSelectedNodeId(null);
      pushEvent('warn', 'Removed building from city.');
    },
    [pushEvent]
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#060a13]">
      <TopHud
        blueprints={BLUEPRINTS}
        activeBlueprintId={activeBlueprintId}
        activeBlueprintName={activeBlueprintName}
        metrics={metrics}
        isPlaying={isPlaying}
        onSelectBlueprint={handleSelectBlueprint}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onOpenImport={() => setModalMode('import')}
        onOpenExport={() => setModalMode('export')}
      />

      {/* Mode Banner */}
      {(placeModeType || connectMode) && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-30 -translate-x-1/2 rounded-full border border-sky-400/50 bg-sky-950/90 px-4 py-1.5 text-xs font-semibold text-sky-200 shadow-lg backdrop-blur-md">
          {placeModeType
            ? `Build Mode: Click any isometric grid tile to drop ${NODE_CATALOG[placeModeType].label}`
            : connectSourceId
              ? 'Wire Mode: Now click the destination building'
              : 'Wire Mode: Click the source building'}
        </div>
      )}

      <IsometricCanvas
        nodes={nodes}
        edges={edges}
        metrics={metrics}
        isPlaying={isPlaying}
        selectedNodeId={selectedNodeId}
        placeModeType={placeModeType}
        connectMode={connectMode}
        connectSourceId={connectSourceId}
        onSelectNode={handleSelectNode}
        onMoveNode={handleMoveNode}
        onPlaceNode={handlePlaceNode}
        onConnectNodes={handleConnectNodes}
      />

      <InspectorPanel
        selectedNode={selectedNode}
        runtimeState={selectedNode ? metrics.nodeStates[selectedNode.id] : undefined}
        events={events}
        onCloseInspector={() => setSelectedNodeId(null)}
        onUpdateNode={handleUpdateNode}
        onDeleteNode={handleDeleteNode}
      />

      <ChaosToolbar
        chaos={chaos}
        placeModeType={placeModeType}
        connectMode={connectMode}
        onChangeChaos={setChaos}
        onResetChaos={() => {
          setChaos(DEFAULT_CHAOS);
          pushEvent('info', 'Reset chaos controls to baseline.');
        }}
        onSelectPlaceType={(t) => {
          setConnectMode(false);
          setConnectSourceId(null);
          setPlaceModeType(t);
        }}
        onToggleConnectMode={() => {
          setPlaceModeType(null);
          setConnectMode((prev) => {
            if (prev) setConnectSourceId(null);
            return !prev;
          });
        }}
      />

      {modalMode && (
        <ImportModal
          mode={modalMode}
          activeNodes={nodes}
          activeEdges={edges}
          activeName={activeBlueprintName}
          onClose={() => setModalMode(null)}
          onImportBlueprint={handleImportBlueprint}
        />
      )}
    </div>
  );
}

export default App;
