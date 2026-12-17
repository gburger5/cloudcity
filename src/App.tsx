import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BLUEPRINTS } from './engine/blueprints';
import { AWS_SERVICE_CATALOG } from './engine/models';
import { evaluateCitySimulation } from './engine/simulator';
import type {
  Blueprint,
  ChaosState,
  CityEdge,
  CityNode,
  LLMModelId,
  NodeType,
  SimEvent,
} from './types/city';
import { LandingStudio } from './components/LandingStudio';
import { City3DCanvas } from './components/City3DCanvas';
import { TopHud } from './components/TopHud';
import { ChaosToolbar } from './components/ChaosToolbar';
import { InspectorPanel } from './components/InspectorPanel';
import { ImportModal } from './components/ImportModal';

const DEFAULT_CHAOS: ChaosState = {
  trafficMultiplier: 1.0,
  quotaStorm: false,
  primaryOutage: false,
  promptCacheBoost: false,
  crossRegionRouter: false,
  wafAttackWave: false,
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
  const [view, setView] = useState<'studio' | 'city'>('studio');

  const [activeBlueprintId, setActiveBlueprintId] = useState(BLUEPRINTS[0].id);
  const [activeBlueprintName, setActiveBlueprintName] = useState(BLUEPRINTS[0].name);
  const [region, setRegion] = useState(BLUEPRINTS[0].region);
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
      message: 'CloudCity 3D live (100% local). Trigger "10x Spike" or "Bedrock 429 Storm"!',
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

  const prevAlertRef = useRef<string>('');
  useEffect(() => {
    let key = 'ok';
    if (chaos.wafAttackWave) {
      key = metrics.wafProtected ? 'ddos-shielded' : 'ddos-meltdown';
      if (prevAlertRef.current !== key) {
        if (metrics.wafProtected) {
          pushEvent(
            'warn',
            `DDoS Attack (+1,200 rps)! AWS WAF Shield absorbing ${metrics.blockedThreatsPerSec}/s — kill WAF to test unshielded impact!`
          );
        } else {
          pushEvent(
            'critical',
            'UNSHIELDED DDoS (+1,200 rps)! No active AWS WAF — downstream services melting down!'
          );
        }
      }
    } else if (chaos.primaryOutage) {
      key = 'outage';
      if (prevAlertRef.current !== key) {
        pushEvent(
          'critical',
          `${region} AZ-1 / primary outage! Traffic dynamically rerouting to AZ-2 / failover.`
        );
      }
    } else if (metrics.throttleRate > 0.12) {
      key = '429';
      if (prevAlertRef.current !== key) {
        pushEvent(
          'critical',
          `Bedrock ThrottlingException 429 (${Math.round(metrics.throttleRate * 100)}%). Enable Prompt Cache or Router!`
        );
      }
    } else if (metrics.errorRate > 0.15) {
      key = 'overload';
      if (prevAlertRef.current !== key) {
        pushEvent(
          'critical',
          `10x Load Spike! Compute/DB saturation exceeded (${Math.round(metrics.errorRate * 100)}% 5xx errors).`
        );
      }
    } else if (chaos.promptCacheBoost && metrics.monthlySavings > 500) {
      key = 'cache-win';
      if (prevAlertRef.current !== key) {
        pushEvent(
          'success',
          `Prompt Caching + ElastiCache active — saving ~$${metrics.monthlySavings.toLocaleString()}/mo.`
        );
      }
    }
    prevAlertRef.current = key;
  }, [chaos, metrics.throttleRate, metrics.errorRate, metrics.wafProtected, metrics.blockedThreatsPerSec, metrics.monthlySavings, pushEvent, region]);

  const handleSelectBlueprint = useCallback(
    (id: string) => {
      const bp = BLUEPRINTS.find((b) => b.id === id);
      if (!bp) return;
      setActiveBlueprintId(bp.id);
      setActiveBlueprintName(bp.name);
      setRegion(bp.region);
      setBaseRps(bp.baseRps);
      setNodes(bp.nodes);
      setEdges(bp.edges);
      setChaos(DEFAULT_CHAOS);
      setSelectedNodeId(null);
      setPlaceModeType(null);
      setConnectMode(false);
      setConnectSourceId(null);
      pushEvent('info', `Loaded AWS blueprint: ${bp.name}`);
    },
    [pushEvent]
  );

  const handleImportBlueprint = useCallback(
    (bp: Blueprint) => {
      setActiveBlueprintId(bp.id);
      setActiveBlueprintName(bp.name);
      setRegion(bp.region);
      setBaseRps(bp.baseRps);
      setNodes(bp.nodes);
      setEdges(bp.edges);
      setChaos(DEFAULT_CHAOS);
      setSelectedNodeId(null);
      setView('city');
      pushEvent(
        'success',
        `Imported "${bp.name}" (${bp.nodes.length} AWS resources, ${bp.edges.length} links).`
      );
    },
    [pushEvent]
  );

  const handleMoveNode = useCallback((nodeId: string, gx: number, gy: number) => {
    setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, gx, gy } : n)));
  }, []);

  const addNodeAt = useCallback(
    (type: NodeType, gx: number, gy: number) => {
      const spec = AWS_SERVICE_CATALOG[type];
      const newNode: CityNode = {
        id: `aws-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        type,
        label: spec.label,
        sublabel: spec.awsService,
        gx,
        gy,
        config: { ...spec.defaultConfig, region },
      };

      setNodes((prev) => {
        // Auto-wire to nearest left-hand upstream node if one exists
        const upstream = [...prev]
          .filter((n) => n.gx < gx && n.type !== 'aurora' && n.type !== 'dynamodb' && n.type !== 's3')
          .sort((a, b) => Math.hypot(gx - a.gx, gy - a.gy) - Math.hypot(gx - b.gx, gy - b.gy))[0];

        if (upstream) {
          setEdges((prevEdges) => [
            ...prevEdges,
            {
              id: `e-${Date.now()}`,
              from: upstream.id,
              to: newNode.id,
              kind:
                type === 'bedrock_fallback'
                  ? 'fallback'
                  : type === 'opensearch' || type === 's3'
                    ? 'rag'
                    : 'primary',
            },
          ]);
        }
        return [...prev, newNode];
      });

      setSelectedNodeId(newNode.id);
      pushEvent('info', `Added ${spec.label} at (${gx}, ${gy}).`);
    },
    [pushEvent, region]
  );

  const handlePlaceNodeIn3D = useCallback(
    (gx: number, gy: number) => {
      if (!placeModeType) return;
      addNodeAt(placeModeType, gx, gy);
      setPlaceModeType(null);
    },
    [addNodeAt, placeModeType]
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
              target?.type === 'bedrock_fallback'
                ? 'fallback'
                : target?.type === 'opensearch' || target?.type === 's3'
                  ? 'rag'
                  : 'primary',
          },
        ];
      });
      setConnectSourceId(null);
      setConnectMode(false);
      pushEvent('success', 'Wired new fiber link between AWS resources.');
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
      pushEvent('warn', 'Removed AWS resource from city.');
    },
    [pushEvent]
  );

  const handleClearBoard = useCallback(() => {
    setActiveBlueprintId('custom-sandbox');
    setActiveBlueprintName('Custom AWS Stack');
    setNodes([
      {
        id: 'r53-root',
        type: 'users',
        label: 'Route 53 Ingress',
        sublabel: 'Amazon Route 53',
        gx: 1,
        gy: 4,
        config: { ...AWS_SERVICE_CATALOG.users.defaultConfig },
      },
    ]);
    setEdges([]);
  }, []);

  const handleChangePrimaryModel = useCallback((model: LLMModelId) => {
    setNodes((prev) =>
      prev.map((n) =>
        n.type === 'bedrock'
          ? { ...n, sublabel: `${region} · ${model}`, config: { ...n.config, model } }
          : n
      )
    );
  }, [region]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  if (view === 'studio') {
    return (
      <>
        <LandingStudio
          blueprints={BLUEPRINTS}
          activeBlueprintId={activeBlueprintId}
          nodes={nodes}
          edges={edges}
          baseRps={baseRps}
          region={region}
          onSelectBlueprint={handleSelectBlueprint}
          onChangeBaseRps={setBaseRps}
          onChangeRegion={setRegion}
          onChangePrimaryModel={handleChangePrimaryModel}
          onDropNewNode={addNodeAt}
          onMoveNode={handleMoveNode}
          onDeleteNode={handleDeleteNode}
          onClearBoard={handleClearBoard}
          onOpenImport={() => setModalMode('import')}
          onLaunch3D={() => setView('city')}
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
      </>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#eaf0fa]">
      <TopHud
        blueprints={BLUEPRINTS}
        activeBlueprintId={activeBlueprintId}
        activeBlueprintName={activeBlueprintName}
        metrics={metrics}
        isPlaying={isPlaying}
        onBackToStudio={() => setView('studio')}
        onSelectBlueprint={handleSelectBlueprint}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onOpenImport={() => setModalMode('import')}
        onOpenExport={() => setModalMode('export')}
      />

      {(placeModeType || connectMode) && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-30 -translate-x-1/2 rounded-full border border-sky-400/50 bg-sky-950/90 px-4 py-1.5 text-xs font-semibold text-sky-200 shadow-lg backdrop-blur-md">
          {placeModeType
            ? `Build Mode: Click any grid tile to drop ${AWS_SERVICE_CATALOG[placeModeType].label}`
            : connectSourceId
              ? 'Wire Mode: Now click the destination AWS building'
              : 'Wire Mode: Click the source AWS building'}
        </div>
      )}

      <City3DCanvas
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
        onPlaceNode={handlePlaceNodeIn3D}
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
