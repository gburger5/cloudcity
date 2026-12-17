import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Camera, Compass, Rotate3d } from 'lucide-react';
import type {
  CityEdge,
  CityNode,
  NodeRuntimeState,
  NodeType,
  SimMetrics,
} from '../types/city';
import { LLM_MODELS, NODE_CATALOG } from '../engine/models';

interface City3DCanvasProps {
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

interface LabelProjection {
  id: string;
  label: string;
  cost: string;
  alertText: string | null;
  alertClass: string;
  x: number;
  y: number;
  visible: boolean;
  selected: boolean;
  utilization: number;
  status: NodeRuntimeState['status'];
}

interface Packet3D {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  progress: number;
  speed: number;
  edgeId: string;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  kind: 'fire' | 'smoke' | 'spark';
}

interface BuildingHandle {
  group: THREE.Group;
  type: NodeType;
  height: number;
  accentMeshes: THREE.Mesh[];
  spinParts: THREE.Object3D[];
  bobParts: { obj: THREE.Object3D; baseY: number }[];
  alarmLight?: THREE.PointLight;
  selectionRing: THREE.Mesh;
  baseColor: THREE.Color;
}

const GRID_COLS = 13;
const GRID_ROWS = 9;
const CELL = 2.4;

function gridToWorld(gx: number, gy: number): THREE.Vector3 {
  const x = (gx - (GRID_COLS - 1) / 2) * CELL;
  const z = (gy - (GRID_ROWS - 1) / 2) * CELL;
  return new THREE.Vector3(x, 0, z);
}

function worldToGrid(x: number, z: number): { gx: number; gy: number } {
  const gx = Math.round(x / CELL + (GRID_COLS - 1) / 2);
  const gy = Math.round(z / CELL + (GRID_ROWS - 1) / 2);
  return {
    gx: Math.max(0, Math.min(GRID_COLS - 1, gx)),
    gy: Math.max(0, Math.min(GRID_ROWS - 1, gy)),
  };
}

function formatMoney(cost: number): string {
  if (cost >= 1_000_000) return `$${(cost / 1_000_000).toFixed(2)}M/mo`;
  if (cost >= 1_000) return `$${(cost / 1_000).toFixed(1)}K/mo`;
  return `$${Math.round(cost)}/mo`;
}

function build3DBuilding(node: CityNode): BuildingHandle {
  const group = new THREE.Group();
  group.userData.nodeId = node.id;

  const spec = NODE_CATALOG[node.type];
  let hexColor = spec.color;
  if ((node.type === 'llm' || node.type === 'fallback') && node.config.model) {
    hexColor = LLM_MODELS[node.config.model].accentColor;
  }
  const baseColor = new THREE.Color(hexColor);
  const darkBodyMat = new THREE.MeshStandardMaterial({
    color: 0x111a2e,
    metalness: 0.65,
    roughness: 0.28,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone().multiplyScalar(0.45),
    emissive: baseColor.clone().multiplyScalar(0.18),
    metalness: 0.55,
    roughness: 0.3,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    emissive: baseColor,
    emissiveIntensity: 1.4,
    metalness: 0.2,
    roughness: 0.2,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: baseColor,
    emissive: baseColor,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.55,
    roughness: 0.1,
    metalness: 0.1,
  });

  const accentMeshes: THREE.Mesh[] = [];
  const spinParts: THREE.Object3D[] = [];
  const bobParts: { obj: THREE.Object3D; baseY: number }[] = [];

  // Glowing ground pad
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(CELL * 0.84, 0.14, CELL * 0.84),
    new THREE.MeshStandardMaterial({
      color: 0x0b1324,
      metalness: 0.7,
      roughness: 0.35,
    })
  );
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  group.add(pad);

  // Selection / status halo ring on ground
  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(CELL * 0.44, CELL * 0.5, 32),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    })
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.16;
  group.add(selectionRing);

  let topHeight = 2.6;

  if (node.type === 'llm' || node.type === 'fallback') {
    // Monumental AI Monolith Obelisk
    topHeight = node.type === 'llm' ? 5.2 : 4.4;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.55, 1.75), darkBodyMat);
    plinth.position.y = 0.42;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const spire = new THREE.Mesh(new THREE.BoxGeometry(1.25, topHeight - 1.2, 1.25), bodyMat);
    spire.position.y = 0.7 + (topHeight - 1.2) / 2;
    spire.castShadow = true;
    group.add(spire);

    // 4 glowing vertical plasma conduits
    for (const [ox, oz] of [
      [-0.64, -0.64],
      [0.64, -0.64],
      [-0.64, 0.64],
      [0.64, 0.64],
    ]) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, topHeight - 1.35, 0.09),
        accentMat.clone()
      );
      strip.position.set(ox, 0.72 + (topHeight - 1.35) / 2, oz);
      group.add(strip);
      accentMeshes.push(strip);
    }

    // Floating rotating crystal octahedron crown
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), accentMat.clone());
    crown.position.y = topHeight + 0.35;
    group.add(crown);
    accentMeshes.push(crown);
    spinParts.push(crown);
    bobParts.push({ obj: crown, baseY: topHeight + 0.35 });

    // Subtle energy halo around crown
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.035, 8, 32), accentMat.clone());
    halo.rotation.x = Math.PI / 2;
    halo.position.y = topHeight + 0.35;
    group.add(halo);
    accentMeshes.push(halo);
    spinParts.push(halo);
  } else if (node.type === 'agent') {
    // Tall Neural Orchestrator Spire with counter-rotating rings
    topHeight = 4.2;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 1.4, 8), darkBodyMat);
    base.position.y = 0.85;
    base.castShadow = true;
    group.add(base);

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.68, 2.2, 8), bodyMat);
    tower.position.y = 2.5;
    tower.castShadow = true;
    group.add(tower);

    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.045, 10, 36), accentMat.clone());
    ring1.position.y = 3.0;
    ring1.rotation.x = 1.1;
    group.add(ring1);
    accentMeshes.push(ring1);
    spinParts.push(ring1);

    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.04, 10, 36), accentMat.clone());
    ring2.position.y = 3.0;
    ring2.rotation.y = 0.9;
    ring2.rotation.x = -0.8;
    group.add(ring2);
    accentMeshes.push(ring2);
    spinParts.push(ring2);

    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 0), accentMat.clone());
    orb.position.y = 3.95;
    group.add(orb);
    accentMeshes.push(orb);
    bobParts.push({ obj: orb, baseY: 3.95 });
  } else if (node.type === 'cache') {
    // Crystalline Semantic Cache Cube inside glowing frame
    topHeight = 2.7;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 1.5), darkBodyMat);
    base.position.y = 0.32;
    group.add(base);

    const glassCube = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.45, 1.25), glassMat);
    glassCube.position.y = 1.25;
    group.add(glassCube);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), accentMat.clone());
    core.position.y = 1.3;
    group.add(core);
    accentMeshes.push(core);
    spinParts.push(core);
    bobParts.push({ obj: core, baseY: 1.3 });
  } else if (node.type === 'guardrail') {
    // Armored Magenta Firewall Gate with glowing laser bars
    topHeight = 3.1;
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 2.5, 1.4), darkBodyMat);
    leftPillar.position.set(-0.62, 1.4, 0);
    leftPillar.castShadow = true;
    group.add(leftPillar);

    const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 2.5, 1.4), darkBodyMat);
    rightPillar.position.set(0.62, 1.4, 0);
    rightPillar.castShadow = true;
    group.add(rightPillar);

    const topBridge = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.35, 1.45), bodyMat);
    topBridge.position.set(0, 2.72, 0);
    topBridge.castShadow = true;
    group.add(topBridge);

    for (let i = 0; i < 4; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.06), accentMat.clone());
      bar.position.set(0, 0.65 + i * 0.52, 0);
      group.add(bar);
      accentMeshes.push(bar);
    }
  } else if (node.type === 'vectordb') {
    // Cluster of 3 glowing hexagonal RAG data silos
    topHeight = 3.0;
    const offsets = [
      [-0.45, -0.32, 2.4],
      [0.45, -0.32, 2.8],
      [0, 0.44, 2.1],
    ];
    for (const [ox, oz, h] of offsets) {
      const silo = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, h, 6), bodyMat);
      silo.position.set(ox, 0.15 + h / 2, oz);
      silo.castShadow = true;
      group.add(silo);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.1, 6), accentMat.clone());
      cap.position.set(ox, 0.16 + h, oz);
      group.add(cap);
      accentMeshes.push(cap);
    }
  } else if (node.type === 'database') {
    // Stacked Vaulted Data Bunker
    topHeight = 2.6;
    for (let i = 0; i < 3; i++) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.85, 0.55, 24), darkBodyMat);
      disc.position.y = 0.45 + i * 0.72;
      disc.castShadow = true;
      group.add(disc);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.04, 8, 32), accentMat.clone());
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.72 + i * 0.72;
      group.add(ring);
      accentMeshes.push(ring);
    }
  } else if (node.type === 'users') {
    // Glowing Holographic Traffic Portal
    topHeight = 2.4;
    const portalRing = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.08, 12, 36), accentMat.clone());
    portalRing.position.y = 1.25;
    group.add(portalRing);
    accentMeshes.push(portalRing);
    spinParts.push(portalRing);

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.05, 10, 32), accentMat.clone());
    innerRing.position.y = 1.25;
    innerRing.rotation.y = Math.PI / 2;
    group.add(innerRing);
    accentMeshes.push(innerRing);
    spinParts.push(innerRing);
  } else if (node.type === 'cdn') {
    // Edge Spire + Rotating Satellite Ring
    topHeight = 3.5;
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.72, 2.7, 8), bodyMat);
    cone.position.y = 1.5;
    cone.castShadow = true;
    group.add(cone);

    const dish = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.05, 8, 32), accentMat.clone());
    dish.rotation.x = Math.PI / 2.4;
    dish.position.y = 2.65;
    group.add(dish);
    accentMeshes.push(dish);
    spinParts.push(dish);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), accentMat.clone());
    tip.position.y = 3.05;
    group.add(tip);
    accentMeshes.push(tip);
  } else {
    // API Gateway / Serverless Compute Architectural Skyscraper
    topHeight = node.type === 'compute' ? 3.4 : 2.9;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.42, topHeight - 0.3, 1.42), bodyMat);
    tower.position.y = 0.15 + (topHeight - 0.3) / 2;
    tower.castShadow = true;
    tower.receiveShadow = true;
    group.add(tower);

    // Glowing horizontal floor bands
    const floors = node.type === 'compute' ? 5 : 4;
    for (let i = 0; i < floors; i++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.07, 1.48), accentMat.clone());
      band.position.y = 0.55 + i * 0.55;
      group.add(band);
      accentMeshes.push(band);
    }
  }

  // Dynamic alarm point light (turns on bright red when building is critical!)
  const alarmLight = new THREE.PointLight(0xef4444, 0, 7);
  alarmLight.position.y = topHeight + 0.8;
  group.add(alarmLight);

  const pos = gridToWorld(node.gx, node.gy);
  group.position.copy(pos);

  return {
    group,
    type: node.type,
    height: topHeight,
    accentMeshes,
    spinParts,
    bobParts,
    alarmLight,
    selectionRing,
    baseColor,
  };
}

export const City3DCanvas: React.FC<City3DCanvasProps> = ({
  nodes,
  edges,
  metrics,
  isPlaying,
  selectedNodeId,
  placeModeType,
  connectMode,
  connectSourceId,
  onSelectNode,
  onPlaceNode,
  onConnectNodes,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [labels, setLabels] = useState<LabelProjection[]>([]);
  const [autoOrbit, setAutoOrbit] = useState(false);

  const autoOrbitRef = useRef(autoOrbit);
  autoOrbitRef.current = autoOrbit;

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

  // Camera controller ref for preset buttons
  const cameraApiRef = useRef<{
    setView: (mode: 'iso' | 'cinematic' | 'top') => void;
  } | null>(null);

  // Scene refs for dynamic updates
  const sceneObjsRef = useRef<{
    scene: THREE.Scene;
    buildingsGroup: THREE.Group;
    edgesGroup: THREE.Group;
    packetsGroup: THREE.Group;
    particlesGroup: THREE.Group;
    buildingHandles: Map<string, BuildingHandle>;
    edgeCurves: Map<string, { curve: THREE.CatmullRomCurve3; edge: CityEdge; tube: THREE.Mesh }>;
    packets: Packet3D[];
    particles: Particle3D[];
  } | null>(null);

  // 1. Initialize Three.js WebGL Scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050914);
    scene.fog = new THREE.FogExp2(0x050914, 0.015);

    const width = container.clientWidth;
    const height = container.clientHeight;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);
    camera.position.set(17, 15.5, 19.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 9;
    controls.maxDistance = 48;
    controls.target.set(0, 0.8, 0);
    controls.autoRotateSpeed = 0.75;

    cameraApiRef.current = {
      setView: (mode) => {
        if (mode === 'iso') {
          camera.position.set(17, 15.5, 19.5);
          controls.target.set(0, 0.8, 0);
        } else if (mode === 'cinematic') {
          camera.position.set(14, 6.2, 16);
          controls.target.set(0.5, 1.8, 0);
        } else {
          camera.position.set(0, 28, 6);
          controls.target.set(0, 0, 0);
        }
        controls.update();
      },
    };

    // Cinematic 3-point lighting + subtle cyberpunk hemisphere glow
    const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 0.85);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xe0f2fe, 1.4);
    dirLight.position.set(18, 28, 16);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 70;
    dirLight.shadow.camera.left = -22;
    dirLight.shadow.camera.right = 22;
    dirLight.shadow.camera.top = 22;
    dirLight.shadow.camera.bottom = -22;
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x818cf8, 0.7);
    rimLight.position.set(-18, 12, -16);
    scene.add(rimLight);

    // Floating Architectural Island Baseplate
    const boardW = GRID_COLS * CELL + 1.4;
    const boardD = GRID_ROWS * CELL + 1.4;
    const islandGeo = new THREE.BoxGeometry(boardW, 0.85, boardD);
    const islandMat = new THREE.MeshStandardMaterial({
      color: 0x0a1122,
      metalness: 0.6,
      roughness: 0.4,
    });
    const island = new THREE.Mesh(islandGeo, islandMat);
    island.position.y = -0.43;
    island.receiveShadow = true;
    scene.add(island);

    // Glowing cyan architectural rim around the island
    const rimEdges = new THREE.EdgesGeometry(islandGeo);
    const rimLine = new THREE.LineSegments(
      rimEdges,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42 })
    );
    rimLine.position.y = -0.43;
    scene.add(rimLine);

    // Precision grid lines on top of island
    const gridGroup = new THREE.Group();
    const gridLineMat = new THREE.LineBasicMaterial({
      color: 0x1e3a5f,
      transparent: true,
      opacity: 0.45,
    });
    for (let x = 0; x <= GRID_COLS; x++) {
      const wx = (x - GRID_COLS / 2) * CELL;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(wx, 0.01, (-GRID_ROWS / 2) * CELL),
        new THREE.Vector3(wx, 0.01, (GRID_ROWS / 2) * CELL),
      ]);
      gridGroup.add(new THREE.Line(geo, gridLineMat));
    }
    for (let z = 0; z <= GRID_ROWS; z++) {
      const wz = (z - GRID_ROWS / 2) * CELL;
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3((-GRID_COLS / 2) * CELL, 0.01, wz),
        new THREE.Vector3((GRID_COLS / 2) * CELL, 0.01, wz),
      ]);
      gridGroup.add(new THREE.Line(geo, gridLineMat));
    }
    scene.add(gridGroup);

    // Subtle atmospheric starfield floating around the city
    const starCount = 450;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 110;
      starPositions[i * 3 + 1] = Math.random() * 45 - 8;
      starPositions[i * 3 + 2] = (Math.random() - 0.5) * 110;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0x94a3b8, size: 0.18, transparent: true, opacity: 0.55 })
    );
    scene.add(stars);

    // Invisible raycast plane for placing buildings on grid
    const hitPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW, boardD),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitPlane.rotation.x = -Math.PI / 2;
    scene.add(hitPlane);

    const buildingsGroup = new THREE.Group();
    const edgesGroup = new THREE.Group();
    const packetsGroup = new THREE.Group();
    const particlesGroup = new THREE.Group();
    scene.add(buildingsGroup, edgesGroup, packetsGroup, particlesGroup);

    sceneObjsRef.current = {
      scene,
      buildingsGroup,
      edgesGroup,
      packetsGroup,
      particlesGroup,
      buildingHandles: new Map(),
      edgeCurves: new Map(),
      packets: [],
      particles: [],
    };

    // Click / Raycasting
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // was orbit drag
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      if (stateRef.current.placeModeType) {
        const hits = raycaster.intersectObject(hitPlane);
        if (hits.length > 0) {
          const { gx, gy } = worldToGrid(hits[0].point.x, hits[0].point.z);
          onPlaceNode(gx, gy);
        }
        return;
      }

      const bHits = raycaster.intersectObjects(buildingsGroup.children, true);
      if (bHits.length > 0) {
        let cur: THREE.Object3D | null = bHits[0].object;
        while (cur && !cur.userData.nodeId) {
          cur = cur.parent;
        }
        const hitId = cur?.userData.nodeId as string | undefined;
        if (hitId) {
          if (stateRef.current.connectMode) {
            if (!stateRef.current.connectSourceId) {
              onSelectNode(hitId);
            } else if (stateRef.current.connectSourceId !== hitId) {
              onConnectNodes(stateRef.current.connectSourceId, hitId);
            }
          } else {
            onSelectNode(hitId);
          }
          return;
        }
      }
      if (!stateRef.current.connectMode) {
        onSelectNode(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Reusable particle geometries
    const packetGeo = new THREE.SphereGeometry(0.16, 10, 10);
    const smokeGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const sparkGeo = new THREE.OctahedronGeometry(0.12, 0);

    let animId = 0;
    let lastTime = performance.now();
    let spawnAcc = 0;
    let labelTick = 0;
    const tmpVec = new THREE.Vector3();

    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      controls.autoRotate = autoOrbitRef.current;
      controls.update();

      const objs = sceneObjsRef.current;
      const st = stateRef.current;

      if (objs) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);

        // Animate buildings, status colors, alarm lights, fire/smoke
        for (const node of st.nodes) {
          const handle = objs.buildingHandles.get(node.id);
          if (!handle) continue;
          const rt = st.metrics.nodeStates[node.id];
          const status = rt?.status ?? 'healthy';
          const isSel = st.selectedNodeId === node.id || st.connectSourceId === node.id;

          // Spin & bob animated parts
          if (st.isPlaying && status !== 'offline') {
            const speedBoost = status === 'critical' ? 2.4 : rt && rt.cacheHitRate > 0.55 ? 2.0 : 1.0;
            for (const sp of handle.spinParts) {
              sp.rotation.y += dt * 1.1 * speedBoost;
            }
            for (const bp of handle.bobParts) {
              bp.obj.position.y = bp.baseY + Math.sin(now * 0.004 + node.gx) * 0.14;
            }
          }

          // Update selection / critical ring
          const ringMat = handle.selectionRing.material as THREE.MeshBasicMaterial;
          if (isSel) {
            ringMat.color.setHex(0x38bdf8);
            ringMat.opacity = 0.85;
          } else if (status === 'critical') {
            ringMat.color.setHex(0xef4444);
            ringMat.opacity = 0.45 + pulse * 0.45;
          } else if (node.type === 'fallback' && rt && rt.rps > 0.3) {
            ringMat.color.setHex(0x10b981);
            ringMat.opacity = 0.5 + pulse * 0.35;
          } else {
            ringMat.opacity = 0;
          }

          // Dynamic accent emissive state & alarm light
          for (const am of handle.accentMeshes) {
            const mat = am.material as THREE.MeshStandardMaterial;
            if (status === 'offline') {
              mat.color.setHex(0x334155);
              mat.emissive.setHex(0x1e293b);
              mat.emissiveIntensity = 0.2;
            } else if (status === 'critical') {
              mat.color.setHex(0xef4444);
              mat.emissive.setHex(0xef4444);
              mat.emissiveIntensity = 1.2 + pulse * 1.6;
            } else if (status === 'standby') {
              mat.color.copy(handle.baseColor).multiplyScalar(0.45);
              mat.emissive.copy(handle.baseColor);
              mat.emissiveIntensity = 0.25;
            } else {
              mat.color.copy(handle.baseColor);
              mat.emissive.copy(handle.baseColor);
              mat.emissiveIntensity =
                node.type === 'fallback' && rt && rt.rps > 0.3 ? 2.2 : 1.15 + pulse * 0.35;
            }
          }

          if (handle.alarmLight) {
            handle.alarmLight.intensity = status === 'critical' ? 2.5 + pulse * 4.5 : 0;
          }

          // Spawn 3D fire & billowing smoke particles on critical / 429 nodes!
          if (st.isPlaying && rt && status === 'critical' && Math.random() < 0.38) {
            const isFire = Math.random() < 0.5;
            const pMat = new THREE.MeshBasicMaterial({
              color: isFire ? (Math.random() < 0.5 ? 0xef4444 : 0xf97316) : 0x475569,
              transparent: true,
              opacity: isFire ? 0.95 : 0.55,
            });
            const pm = new THREE.Mesh(isFire ? sparkGeo : smokeGeo, pMat);
            const wp = handle.group.position;
            pm.position.set(
              wp.x + (Math.random() - 0.5) * 0.9,
              handle.height + 0.1,
              wp.z + (Math.random() - 0.5) * 0.9
            );
            objs.particlesGroup.add(pm);
            objs.particles.push({
              mesh: pm,
              vx: (Math.random() - 0.5) * 0.6,
              vy: isFire ? 1.8 + Math.random() * 1.4 : 1.2 + Math.random() * 0.9,
              vz: (Math.random() - 0.5) * 0.6,
              life: 0,
              maxLife: isFire ? 0.75 : 1.4,
              kind: isFire ? 'fire' : 'smoke',
            });
          } else if (
            st.isPlaying &&
            rt &&
            node.type === 'cache' &&
            rt.cacheHitRate >= 0.6 &&
            Math.random() < 0.16
          ) {
            const pMat = new THREE.MeshBasicMaterial({
              color: 0x22d3ee,
              transparent: true,
              opacity: 0.9,
            });
            const pm = new THREE.Mesh(sparkGeo, pMat);
            const wp = handle.group.position;
            pm.position.set(
              wp.x + (Math.random() - 0.5) * 0.8,
              handle.height - 0.4,
              wp.z + (Math.random() - 0.5) * 0.8
            );
            objs.particlesGroup.add(pm);
            objs.particles.push({
              mesh: pm,
              vx: (Math.random() - 0.5) * 0.4,
              vy: 1.9,
              vz: (Math.random() - 0.5) * 0.4,
              life: 0,
              maxLife: 0.7,
              kind: 'spark',
            });
          }
        }

        // Update glowing edge tube colors for active failover / critical paths
        for (const [, ec] of objs.edgeCurves) {
          const dstRt = st.metrics.nodeStates[ec.edge.to];
          const srcRt = st.metrics.nodeStates[ec.edge.from];
          const mat = ec.tube.material as THREE.MeshStandardMaterial;
          if (ec.edge.kind === 'fallback') {
            const active = Boolean(dstRt && dstRt.rps > 0.3);
            mat.color.setHex(active ? 0x10b981 : 0x334155);
            mat.emissive.setHex(active ? 0x10b981 : 0x0f172a);
            mat.emissiveIntensity = active ? 1.6 : 0.1;
            mat.opacity = active ? 0.95 : 0.3;
          } else if (srcRt?.status === 'critical' || dstRt?.status === 'critical') {
            mat.color.setHex(0xef4444);
            mat.emissive.setHex(0xef4444);
            mat.emissiveIntensity = 1.2;
          } else if (ec.edge.kind === 'rag') {
            mat.color.setHex(0x14b8a6);
            mat.emissive.setHex(0x14b8a6);
            mat.emissiveIntensity = 0.7;
          } else {
            mat.color.setHex(0x38bdf8);
            mat.emissive.setHex(0x38bdf8);
            mat.emissiveIntensity = 0.65;
          }
        }

        // Spawn 3D energy packets racing along curved highways
        if (st.isPlaying) {
          spawnAcc += dt * Math.min(34, 8 + st.metrics.totalRps * 0.35);
          while (spawnAcc >= 1) {
            spawnAcc -= 1;
            for (const [, ec] of objs.edgeCurves) {
              const srcRt = st.metrics.nodeStates[ec.edge.from];
              const dstRt = st.metrics.nodeStates[ec.edge.to];
              if (ec.edge.kind === 'fallback') {
                if (!dstRt || dstRt.rps < 0.3) continue;
              } else if (!srcRt || srcRt.status === 'offline' || srcRt.rps < 0.1) {
                continue;
              }
              if (Math.random() > 0.5) continue;

              const dstNode = st.nodes.find((n) => n.id === ec.edge.to);
              let pColor = 0x38bdf8;
              if (ec.edge.kind === 'fallback') pColor = 0x34d399;
              else if (dstRt && (dstRt.throttledRate > 0.1 || dstRt.errorRate > 0.2)) pColor = 0xef4444;
              else if (dstNode?.type === 'llm') pColor = 0xfbbf24;
              else if (dstNode?.type === 'vectordb') pColor = 0x2dd4bf;

              const pMesh = new THREE.Mesh(
                packetGeo,
                new THREE.MeshBasicMaterial({ color: pColor })
              );
              objs.packetsGroup.add(pMesh);
              objs.packets.push({
                mesh: pMesh,
                curve: ec.curve,
                progress: 0,
                speed: 0.45 + Math.random() * 0.45,
                edgeId: ec.edge.id,
              });
            }
          }
          // Cap active 3D packets
          while (objs.packets.length > 220) {
            const old = objs.packets.shift();
            if (old) {
              objs.packetsGroup.remove(old.mesh);
              (old.mesh.material as THREE.Material).dispose();
            }
          }
        }

        // Advance packets
        for (let i = objs.packets.length - 1; i >= 0; i--) {
          const p = objs.packets[i];
          if (st.isPlaying) p.progress += dt * p.speed;
          if (p.progress >= 1) {
            objs.packetsGroup.remove(p.mesh);
            (p.mesh.material as THREE.Material).dispose();
            objs.packets.splice(i, 1);
          } else {
            p.curve.getPointAt(p.progress, p.mesh.position);
          }
        }

        // Advance fire / smoke / spark particles
        for (let i = objs.particles.length - 1; i >= 0; i--) {
          const pt = objs.particles[i];
          if (st.isPlaying) {
            pt.life += dt;
            pt.mesh.position.x += pt.vx * dt;
            pt.mesh.position.y += pt.vy * dt;
            pt.mesh.position.z += pt.vz * dt;
          }
          if (pt.life >= pt.maxLife) {
            objs.particlesGroup.remove(pt.mesh);
            (pt.mesh.material as THREE.Material).dispose();
            objs.particles.splice(i, 1);
          } else {
            const frac = pt.life / pt.maxLife;
            const mat = pt.mesh.material as THREE.MeshBasicMaterial;
            mat.opacity = (1 - frac) * (pt.kind === 'smoke' ? 0.5 : 0.95);
            const scale = pt.kind === 'smoke' ? 1 + frac * 2.2 : 1 - frac * 0.45;
            pt.mesh.scale.setScalar(scale);
          }
        }

        // Project 3D building positions to 2D screen space for ultra-crisp HTML labels (~20Hz)
        labelTick++;
        if (labelTick % 3 === 0) {
          const w = container.clientWidth;
          const h = container.clientHeight;
          const nextLabels: LabelProjection[] = [];
          for (const node of st.nodes) {
            const handle = objs.buildingHandles.get(node.id);
            if (!handle) continue;
            const rt = st.metrics.nodeStates[node.id];
            const status = rt?.status ?? 'healthy';

            tmpVec.set(
              handle.group.position.x,
              handle.height + (node.type === 'llm' || node.type === 'fallback' ? 1.15 : 0.65),
              handle.group.position.z
            );
            tmpVec.project(camera);

            const sx = (tmpVec.x * 0.5 + 0.5) * w;
            const sy = (-tmpVec.y * 0.5 + 0.5) * h;
            const visible = tmpVec.z < 1 && sx > -80 && sx < w + 80 && sy > 45 && sy < h - 45;

            let alertText: string | null = null;
            let alertClass = 'bg-rose-500 text-white';
            if (status === 'offline') {
              alertText = 'OFFLINE';
            } else if (rt && rt.throttledRate > 0.08) {
              alertText = `429 THROTTLED ${Math.round(rt.throttledRate * 100)}%`;
            } else if (rt && status === 'critical') {
              alertText = `OVERLOADED ${Math.round(rt.utilization * 100)}%`;
            } else if (node.type === 'fallback' && rt && rt.rps > 0.3) {
              alertText = 'FAILOVER ACTIVE';
              alertClass = 'bg-emerald-500 text-slate-950';
            } else if (node.type === 'cache' && rt && rt.cacheHitRate >= 0.6) {
              alertText = `${Math.round(rt.cacheHitRate * 100)}% CACHE HIT`;
              alertClass = 'bg-cyan-400 text-slate-950';
            }

            nextLabels.push({
              id: node.id,
              label: node.label,
              cost: rt && rt.monthlyCost > 0 ? formatMoney(rt.monthlyCost) : '',
              alertText,
              alertClass,
              x: sx,
              y: sy,
              visible,
              selected: st.selectedNodeId === node.id,
              utilization: rt?.utilization ?? 0,
              status,
            });
          }
          setLabels(nextLabels);
        }
      }

      renderer.render(scene, camera);
      animId = requestAnimationFrame(animate);
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onConnectNodes, onPlaceNode, onSelectNode]);

  // 2. Sync Nodes & Edges into 3D Scene whenever blueprint or edits change
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;

    // Clear old buildings
    while (objs.buildingsGroup.children.length > 0) {
      objs.buildingsGroup.remove(objs.buildingsGroup.children[0]);
    }
    objs.buildingHandles.clear();

    // Build new 3D buildings
    for (const node of nodes) {
      const handle = build3DBuilding(node);
      objs.buildingsGroup.add(handle.group);
      objs.buildingHandles.set(node.id, handle);
    }

    // Clear old edges & packets
    while (objs.edgesGroup.children.length > 0) {
      objs.edgesGroup.remove(objs.edgesGroup.children[0]);
    }
    while (objs.packetsGroup.children.length > 0) {
      objs.packetsGroup.remove(objs.packetsGroup.children[0]);
    }
    objs.edgeCurves.clear();
    objs.packets = [];

    // Build elevated curved 3D glowing data highways
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    for (const edge of edges) {
      const src = nodeMap.get(edge.from);
      const dst = nodeMap.get(edge.to);
      if (!src || !dst) continue;

      const p1 = gridToWorld(src.gx, src.gy);
      const p2 = gridToWorld(dst.gx, dst.gy);
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      // Graceful low architectural arch over the city
      const arcHeight = edge.kind === 'fallback' ? 1.4 : edge.kind === 'rag' ? 0.95 : 0.45;
      p1.y = 0.28;
      p2.y = 0.28;
      mid.y = arcHeight;

      const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
      const tubeGeo = new THREE.TubeGeometry(curve, 24, edge.kind === 'fallback' ? 0.055 : 0.075, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: edge.kind === 'fallback' ? 0x10b981 : 0x38bdf8,
        emissive: edge.kind === 'fallback' ? 0x10b981 : 0x38bdf8,
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: 0.78,
        roughness: 0.2,
      });
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      objs.edgesGroup.add(tube);
      objs.edgeCurves.set(edge.id, { curve, edge, tube });
    }
  }, [nodes, edges]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        ref={containerRef}
        className={`h-full w-full ${placeModeType ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
      />

      {/* Crisp 3D-Projected Floating Building Labels */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        {labels.map((lb) =>
          lb.visible ? (
            <div
              key={lb.id}
              style={{
                transform: `translate(-50%, -100%) translate3d(${lb.x}px, ${lb.y}px, 0)`,
              }}
              className="absolute top-0 left-0 flex flex-col items-center gap-0.5 will-change-transform"
            >
              {lb.alertText && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide shadow-lg ${lb.alertClass}`}
                >
                  {lb.alertText}
                </span>
              )}
              <div
                className={`rounded-lg border px-2 py-0.5 text-center shadow-lg backdrop-blur-md ${
                  lb.selected
                    ? 'border-sky-400 bg-sky-950/90 text-sky-200'
                    : lb.status === 'critical'
                      ? 'border-rose-500/70 bg-slate-950/90 text-rose-200'
                      : 'border-slate-700/70 bg-slate-950/80 text-slate-100'
                }`}
              >
                <div className="whitespace-nowrap text-[11px] font-semibold leading-tight">
                  {lb.label}
                </div>
                {lb.cost && (
                  <div className="font-mono text-[10px] font-bold text-amber-300">
                    {lb.cost}
                  </div>
                )}
              </div>
            </div>
          ) : null
        )}
      </div>

      {/* Camera & 360° Cinematic Orbit Controls (Bottom-Left) */}
      <div className="pointer-events-auto fixed bottom-4 left-4 z-20 flex flex-col gap-1.5 rounded-2xl border border-slate-700/70 bg-slate-950/85 p-2 shadow-2xl backdrop-blur-xl">
        <button
          onClick={() => setAutoOrbit((v) => !v)}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            autoOrbit
              ? 'border-sky-400 bg-sky-500/25 text-sky-200 shadow-lg shadow-sky-500/20'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-sky-400/60'
          }`}
          title="Cinematic 360° auto-orbit for demos & screen recordings"
        >
          <Rotate3d className={`h-3.5 w-3.5 text-sky-400 ${autoOrbit ? 'animate-spin' : ''}`} />
          360° Orbit
        </button>
        <div className="flex gap-1">
          <button
            onClick={() => cameraApiRef.current?.setView('iso')}
            className="flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-slate-600 hover:text-white"
            title="Isometric 3D angle"
          >
            Iso
          </button>
          <button
            onClick={() => cameraApiRef.current?.setView('cinematic')}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-slate-600 hover:text-white"
            title="Low cinematic angle"
          >
            <Camera className="h-3 w-3" />
            Low
          </button>
          <button
            onClick={() => cameraApiRef.current?.setView('top')}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-slate-600 hover:text-white"
            title="Top-down tactical map"
          >
            <Compass className="h-3 w-3" />
            Top
          </button>
        </div>
      </div>
    </div>
  );
};
