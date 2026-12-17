import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Camera, Compass, Moon, Rotate3d, Sun } from 'lucide-react';
import type {
  CityEdge,
  CityNode,
  NodeRuntimeState,
  NodeType,
  SimMetrics,
} from '../types/city';
import { AWS_SERVICE_CATALOG, BEDROCK_MODELS } from '../engine/models';
import { createClayFacadeTexture, createClayGroundTexture } from '../engine/textures';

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
  shortLabel: string;
  cost: string;
  color: string;
  alertText: string | null;
  alertBg: string;
  x: number;
  y: number;
  visible: boolean;
  selected: boolean;
  status: NodeRuntimeState['status'];
}

interface FiberPacket3D {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  progress: number;
  speed: number;
}

interface AttackBolt3D {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  target: THREE.Vector3;
  progress: number;
  speed: number;
  blockedByWaf: boolean;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  kind: 'fire' | 'smoke' | 'shield';
}

interface BuildingHandle {
  group: THREE.Group;
  type: NodeType;
  height: number;
  accentMeshes: THREE.Mesh[];
  spinParts: THREE.Object3D[];
  bobParts: { obj: THREE.Object3D; baseY: number }[];
  shieldDome?: THREE.Mesh;
  selectionRing: THREE.Mesh;
  baseColor: THREE.Color;
}

const GRID_COLS = 13;
const GRID_ROWS = 9;
const CELL = 2.6;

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
  if (cost >= 1_000_000) return `$${(cost / 1_000_000).toFixed(1)}M`;
  if (cost >= 1_000) return `$${(cost / 1_000).toFixed(1)}K`;
  return `$${Math.round(cost)}`;
}

const facadeCache = new Map<string, THREE.CanvasTexture>();
function getClayFacade(hex: string) {
  let entry = facadeCache.get(hex);
  if (!entry) {
    entry = createClayFacadeTexture(hex);
    facadeCache.set(hex, entry);
  }
  return entry;
}

function buildClayTree(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  const planter = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.14, 0.48),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.7 })
  );
  planter.position.y = 0.07;
  planter.castShadow = true;
  g.add(planter);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.06, 0.34, 8),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 })
  );
  trunk.position.y = 0.24;
  g.add(trunk);

  const foliage = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.72, 8),
    new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.8, metalness: 0.02 })
  );
  foliage.position.y = 0.66;
  foliage.castShadow = true;
  g.add(foliage);

  g.position.set(x, 0, z);
  return g;
}

function buildClayBuilding(node: CityNode): BuildingHandle {
  const group = new THREE.Group();
  group.userData.nodeId = node.id;

  const spec = AWS_SERVICE_CATALOG[node.type];
  let hexColor = spec.color;
  if ((node.type === 'bedrock' || node.type === 'bedrock_fallback') && node.config.model) {
    hexColor = BEDROCK_MODELS[node.config.model].accentColor;
  }

  const baseColor = new THREE.Color(hexColor);
  const facadeTex = getClayFacade(hexColor);

  const whiteClayMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.06,
  });

  const slateMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.58,
    metalness: 0.14,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.35,
  });

  const windowWallMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    roughness: 0.38,
    metalness: 0.18,
  });

  const frostedGlassMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone().lerp(new THREE.Color(0xffffff), 0.45),
    transparent: true,
    opacity: 0.62,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: 0.9,
  });

  const makeAccentMat = () =>
    new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.2,
    });

  const accentMeshes: THREE.Mesh[] = [];
  const spinParts: THREE.Object3D[] = [];
  const bobParts: { obj: THREE.Object3D; baseY: number }[] = [];
  let shieldDome: THREE.Mesh | undefined;

  // Crisp elevated foundation plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.84, 0.16, CELL * 0.84), whiteClayMat);
  plinth.position.y = 0.08;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // Colored AWS category curb stripe
  const curb = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.62, 0.06, 0.08), makeAccentMat());
  curb.position.set(0, 0.16, CELL * 0.4);
  group.add(curb);
  accentMeshes.push(curb);

  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(CELL * 0.47, CELL * 0.54, 48),
    new THREE.MeshBasicMaterial({
      color: 0x5b6cff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    })
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.025;
  group.add(selectionRing);

  let topHeight = 2.8;

  if (node.type === 'bedrock' || node.type === 'bedrock_fallback') {
    topHeight = node.type === 'bedrock' ? 5.2 : 4.3;
    const podium = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 1.85), slateMat);
    podium.position.y = 0.44;
    podium.castShadow = true;
    group.add(podium);

    const lowerH = (topHeight - 1.2) * 0.6;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.44, lowerH, 1.44), windowWallMat);
    lower.position.y = 0.72 + lowerH / 2;
    lower.castShadow = true;
    group.add(lower);

    const upperH = (topHeight - 1.2) * 0.42;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.08, upperH, 1.08), windowWallMat);
    upper.position.y = 0.72 + lowerH + upperH / 2;
    upper.castShadow = true;
    group.add(upper);

    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), makeAccentMat());
    crystal.position.y = topHeight + 0.28;
    crystal.castShadow = true;
    group.add(crystal);
    accentMeshes.push(crystal);
    spinParts.push(crystal);
    bobParts.push({ obj: crystal, baseY: topHeight + 0.28 });

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 12, 48), makeAccentMat());
    ring.rotation.x = Math.PI / 2.2;
    ring.position.y = topHeight + 0.28;
    group.add(ring);
    accentMeshes.push(ring);
    spinParts.push(ring);
  } else if (node.type === 'ec2' || node.type === 'eks') {
    topHeight = node.type === 'eks' ? 3.8 : 3.4;
    const towers =
      node.type === 'eks'
        ? [
            [-0.48, -0.42, 3.2, 0.62],
            [0.48, -0.42, 2.7, 0.62],
            [-0.48, 0.42, 2.5, 0.62],
            [0.48, 0.42, 3.0, 0.62],
          ]
        : [
            [-0.48, -0.22, 2.9, 0.7],
            [0.46, -0.14, 2.4, 0.66],
            [0.04, 0.45, 1.95, 0.64],
          ];
    for (const [ox, oz, h, w] of towers) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), windowWallMat);
      t.position.set(ox, 0.16 + h / 2, oz);
      t.castShadow = true;
      group.add(t);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.1, w + 0.04), darkTrimMat);
      roof.position.set(ox, 0.16 + h, oz);
      group.add(roof);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.26), frostedGlassMat);
    bridge.position.set(0, 1.75, -0.18);
    group.add(bridge);
  } else if (node.type === 'alb') {
    topHeight = 2.5;
    const hall = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.25, 1.42), windowWallMat);
    hall.position.y = 0.8;
    hall.castShadow = true;
    group.add(hall);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.18, 1.62), whiteClayMat);
    canopy.position.y = 1.5;
    canopy.castShadow = true;
    group.add(canopy);

    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.065, 12, 36, Math.PI),
      makeAccentMat()
    );
    arch.position.y = 1.58;
    group.add(arch);
    accentMeshes.push(arch);
  } else if (node.type === 'ecs') {
    topHeight = 3.6;
    for (let i = 0; i < 3; i++) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.72, 1.42), windowWallMat);
      pod.position.y = 0.7 + i * 0.94;
      pod.castShadow = true;
      group.add(pod);

      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 1.52), darkTrimMat);
      slab.position.y = 1.1 + i * 0.94;
      group.add(slab);
    }
  } else if (node.type === 'waf' || node.type === 'guardrail') {
    topHeight = 3.1;
    for (const ox of [-0.64, 0.64]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 2.5, 1.28), darkTrimMat);
      pylon.position.set(ox, 1.42, 0);
      pylon.castShadow = true;
      group.add(pylon);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 1.38), whiteClayMat);
    top.position.y = 2.76;
    top.castShadow = true;
    group.add(top);

    const shield = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 2.15), frostedGlassMat);
    shield.position.y = 1.42;
    group.add(shield);

    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.05), makeAccentMat());
      bar.position.y = 0.74 + i * 0.65;
      group.add(bar);
      accentMeshes.push(bar);
    }

    // Translucent Protective Energy Dome that activates visually during DDoS!
    shieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        wireframe: true,
        transparent: true,
        opacity: 0.0,
      })
    );
    shieldDome.position.y = 0.16;
    group.add(shieldDome);
  } else if (node.type === 'acm' || node.type === 'cognito') {
    topHeight = 2.7;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 1.2, 8), darkTrimMat);
    base.position.y = 0.76;
    base.castShadow = true;
    group.add(base);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), makeAccentMat());
    gem.position.y = 2.0;
    gem.castShadow = true;
    group.add(gem);
    accentMeshes.push(gem);
    spinParts.push(gem);
    bobParts.push({ obj: gem, baseY: 2.0 });
  } else if (node.type === 'sqs' || node.type === 'sns' || node.type === 'eventbridge') {
    topHeight = 2.1;
    for (let i = -1; i <= 1; i++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.85, 1.45), whiteClayMat);
      slot.position.set(i * 0.56, 0.6, 0);
      slot.castShadow = true;
      group.add(slot);

      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 1.28), makeAccentMat());
      bar.position.set(i * 0.56, 1.08, 0);
      group.add(bar);
      accentMeshes.push(bar);
    }
  } else if (node.type === 'stepfunctions' || node.type === 'kinesis') {
    topHeight = 2.6;
    for (let i = 0; i < 3; i++) {
      const w = 1.65 - i * 0.38;
      const step = new THREE.Mesh(new THREE.BoxGeometry(w, 0.55, w), i === 2 ? makeAccentMat() : whiteClayMat);
      step.position.y = 0.44 + i * 0.58;
      step.castShadow = true;
      group.add(step);
      if (i === 2) accentMeshes.push(step);
    }
  } else if (node.type === 'cache') {
    topHeight = 2.7;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.34, 1.58), darkTrimMat);
    base.position.y = 0.33;
    group.add(base);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.58, 1.32), frostedGlassMat);
    glass.position.y = 1.32;
    group.add(glass);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), makeAccentMat());
    core.position.y = 1.34;
    group.add(core);
    accentMeshes.push(core);
    spinParts.push(core);
    bobParts.push({ obj: core, baseY: 1.34 });

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 1.5), whiteClayMat);
    roof.position.y = 2.2;
    roof.castShadow = true;
    group.add(roof);
  } else if (node.type === 'opensearch') {
    topHeight = 3.1;
    const silos = [
      [-0.46, -0.32, 2.3],
      [0.46, -0.32, 2.8],
      [0, 0.46, 2.0],
    ];
    for (const [ox, oz, h] of silos) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, h, 6), whiteClayMat);
      cyl.position.set(ox, 0.16 + h / 2, oz);
      cyl.castShadow = true;
      group.add(cyl);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.14, 6), makeAccentMat());
      cap.position.set(ox, 0.16 + h, oz);
      group.add(cap);
      accentMeshes.push(cap);
    }
  } else if (node.type === 'aurora' || node.type === 'dynamodb') {
    topHeight = 2.7;
    const tiers = node.type === 'aurora' ? 3 : 2;
    for (let i = 0; i < tiers; i++) {
      const y = 0.5 + i * 0.7;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.84, 0.54, 32), whiteClayMat);
      drum.position.y = y;
      drum.castShadow = true;
      group.add(drum);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.04, 10, 48), makeAccentMat());
      collar.rotation.x = Math.PI / 2;
      collar.position.y = y + 0.28;
      group.add(collar);
      accentMeshes.push(collar);
    }
  } else if (node.type === 's3') {
    topHeight = 2.6;
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.88, 1.3, 24), whiteClayMat);
    vault.position.y = 0.82;
    vault.castShadow = true;
    group.add(vault);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.78, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      frostedGlassMat
    );
    dome.position.y = 1.47;
    group.add(dome);

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 10, 36), makeAccentMat());
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.47;
    group.add(band);
    accentMeshes.push(band);
  } else if (node.type === 'users') {
    topHeight = 2.4;
    const outer = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.07, 14, 48), makeAccentMat());
    outer.position.y = 1.24;
    outer.castShadow = true;
    group.add(outer);
    accentMeshes.push(outer);
    spinParts.push(outer);
  } else if (node.type === 'cdn') {
    topHeight = 3.6;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.74, 2.75, 12), windowWallMat);
    spire.position.y = 1.54;
    spire.castShadow = true;
    group.add(spire);

    const sat = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.045, 12, 48), makeAccentMat());
    sat.rotation.x = Math.PI / 2.3;
    sat.position.y = 2.64;
    group.add(sat);
    accentMeshes.push(sat);
    spinParts.push(sat);
  } else {
    topHeight = 3.1;
    const hub = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.5, 1.42), windowWallMat);
    hub.position.y = 1.4;
    hub.castShadow = true;
    group.add(hub);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.16, 1.52), darkTrimMat);
    roof.position.y = 2.72;
    group.add(roof);
  }

  const pos = gridToWorld(node.gx, node.gy);
  group.position.copy(pos);

  return {
    group,
    type: node.type,
    height: topHeight,
    accentMeshes,
    spinParts,
    bobParts,
    shieldDome,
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
  const [darkMode, setDarkMode] = useState(false);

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

  const cameraApiRef = useRef<{
    setView: (mode: 'iso' | 'cinematic' | 'top') => void;
    setDark: (isDark: boolean) => void;
  } | null>(null);

  const sceneObjsRef = useRef<{
    scene: THREE.Scene;
    buildingsGroup: THREE.Group;
    edgesGroup: THREE.Group;
    packetsGroup: THREE.Group;
    particlesGroup: THREE.Group;
    buildingHandles: Map<string, BuildingHandle>;
    edgeCurves: Map<string, { curve: THREE.CatmullRomCurve3; edge: CityEdge; tube: THREE.Mesh }>;
    packets: FiberPacket3D[];
    attackBolts: AttackBolt3D[];
    particles: Particle3D[];
  } | null>(null);

  useEffect(() => {
    cameraApiRef.current?.setDark(darkMode);
  }, [darkMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbe3f0);
    scene.fog = new THREE.FogExp2(0xdbe3f0, 0.0075);

    const width = container.clientWidth;
    const height = container.clientHeight;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 240);
    camera.position.set(22, 18.5, 24.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 10;
    controls.maxDistance = 58;
    controls.target.set(0.4, 0.8, 0);
    controls.autoRotateSpeed = 0.55;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.25);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.75);
    keyLight.position.set(20, 34, 20);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 95;
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x818cf8, 0.6);
    rimLight.position.set(-22, 18, -16);
    scene.add(rimLight);

    cameraApiRef.current = {
      setView: (mode) => {
        if (mode === 'iso') {
          camera.position.set(22, 18.5, 24.5);
          controls.target.set(0.4, 0.8, 0);
        } else if (mode === 'cinematic') {
          camera.position.set(17.5, 7.6, 20.5);
          controls.target.set(0.6, 1.6, 0);
        } else {
          camera.position.set(0, 36, 6);
          controls.target.set(0, 0, 0);
        }
        controls.update();
      },
      setDark: (isDark) => {
        if (isDark) {
          scene.background = new THREE.Color(0x0b0f17);
          scene.fog = new THREE.FogExp2(0x0b0f17, 0.011);
          hemi.color.setHex(0x8ba3c7);
          hemi.groundColor.setHex(0x111827);
          hemi.intensity = 0.85;
          keyLight.intensity = 1.2;
        } else {
          scene.background = new THREE.Color(0xdbe3f0);
          scene.fog = new THREE.FogExp2(0xdbe3f0, 0.0075);
          hemi.color.setHex(0xffffff);
          hemi.groundColor.setHex(0x94a3b8);
          hemi.intensity = 1.25;
          keyLight.intensity = 1.75;
        }
      },
    };

    const boardW = GRID_COLS * CELL + 2.4;
    const boardD = GRID_ROWS * CELL + 2.4;
    const groundTex = createClayGroundTexture();
    const topMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.78,
      metalness: 0.05,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.65,
      metalness: 0.12,
    });

    const island = new THREE.Mesh(new THREE.BoxGeometry(boardW, 0.8, boardD), [
      sideMat,
      sideMat,
      topMat,
      sideMat,
      sideMat,
      sideMat,
    ]);
    island.position.y = -0.4;
    island.receiveShadow = true;
    scene.add(island);

    const treeGroup = new THREE.Group();
    const treeSpots: [number, number][] = [
      [-boardW / 2 + 1.2, -boardD / 2 + 1.2],
      [-boardW / 2 + 2.3, -boardD / 2 + 1.2],
      [boardW / 2 - 1.2, -boardD / 2 + 1.2],
      [boardW / 2 - 2.3, -boardD / 2 + 1.2],
      [-boardW / 2 + 1.2, boardD / 2 - 1.5],
      [boardW / 2 - 1.2, boardD / 2 - 1.5],
    ];
    for (const [tx, tz] of treeSpots) treeGroup.add(buildClayTree(tx, tz));
    scene.add(treeGroup);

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
      attackBolts: [],
      particles: [],
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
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
        while (cur && !cur.userData.nodeId) cur = cur.parent;
        const hitId = cur?.userData.nodeId as string | undefined;
        if (hitId) {
          if (stateRef.current.connectMode) {
            if (!stateRef.current.connectSourceId) onSelectNode(hitId);
            else if (stateRef.current.connectSourceId !== hitId)
              onConnectNodes(stateRef.current.connectSourceId, hitId);
          } else {
            onSelectNode(hitId);
          }
          return;
        }
      }
      if (!stateRef.current.connectMode) onSelectNode(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const streakGeo = new THREE.CapsuleGeometry(0.06, 0.4, 6, 10);
    streakGeo.rotateX(Math.PI / 2);
    const boltGeo = new THREE.CapsuleGeometry(0.085, 0.7, 6, 8);
    boltGeo.rotateX(Math.PI / 2);
    const smokeGeo = new THREE.SphereGeometry(0.24, 10, 10);
    const emberGeo = new THREE.OctahedronGeometry(0.11, 0);

    let animId = 0;
    let lastTime = performance.now();
    let spawnAcc = 0;
    let attackAcc = 0;
    let labelTick = 0;
    const tmpVec = new THREE.Vector3();
    const tmpTangent = new THREE.Vector3();

    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      controls.autoRotate = autoOrbitRef.current;
      controls.update();

      const objs = sceneObjsRef.current;
      const st = stateRef.current;

      if (objs) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);

        for (const node of st.nodes) {
          const handle = objs.buildingHandles.get(node.id);
          if (!handle) continue;
          const rt = st.metrics.nodeStates[node.id];
          const status = rt?.status ?? 'healthy';
          const isSel = st.selectedNodeId === node.id || st.connectSourceId === node.id;

          if (st.isPlaying && status !== 'offline') {
            for (const sp of handle.spinParts) sp.rotation.y += dt * 0.9;
            for (const bp of handle.bobParts) {
              bp.obj.position.y = bp.baseY + Math.sin(now * 0.0038 + node.gx) * 0.1;
            }
          }

          // WAF / Guardrail Energy Shield Dome activates visually during DDoS!
          if (handle.shieldDome) {
            const sMat = handle.shieldDome.material as THREE.MeshBasicMaterial;
            if (st.metrics.ddosActive && status !== 'offline') {
              sMat.opacity = 0.25 + pulse * 0.35;
              sMat.color.setHex(0x3b82f6);
              handle.shieldDome.rotation.y += dt * 1.4;
            } else {
              sMat.opacity = 0;
            }
          }

          const ringMat = handle.selectionRing.material as THREE.MeshBasicMaterial;
          if (isSel) {
            ringMat.color.setHex(0x5b6cff);
            ringMat.opacity = 0.85;
          } else if (status === 'critical') {
            ringMat.color.setHex(0xef4444);
            ringMat.opacity = 0.5 + pulse * 0.45;
          } else if (st.metrics.ddosActive && (node.type === 'waf' || node.type === 'guardrail') && status !== 'offline') {
            ringMat.color.setHex(0x3b82f6);
            ringMat.opacity = 0.55 + pulse * 0.4;
          } else if (node.type === 'bedrock_fallback' && rt && rt.rps > 0.3) {
            ringMat.color.setHex(0x10b981);
            ringMat.opacity = 0.55 + pulse * 0.3;
          } else {
            ringMat.opacity = 0;
          }

          for (const am of handle.accentMeshes) {
            const mat = am.material as THREE.MeshStandardMaterial;
            if (status === 'offline') {
              mat.color.setHex(0x64748b);
              mat.emissiveIntensity = 0;
            } else if (status === 'critical') {
              mat.color.setHex(0xef4444);
              mat.emissive.setHex(0xef4444);
              mat.emissiveIntensity = 0.65 + pulse * 0.5;
            } else {
              mat.color.copy(handle.baseColor);
              mat.emissive.copy(handle.baseColor);
              mat.emissiveIntensity = 0.28;
            }
          }

          // Dramatic 3D fire & smoke on overloaded / 429 / DDoS-melted buildings!
          if (st.isPlaying && rt && status === 'critical' && Math.random() < 0.45) {
            const isFire = Math.random() < 0.55;
            const pm = new THREE.Mesh(
              isFire ? emberGeo : smokeGeo,
              new THREE.MeshStandardMaterial({
                color: isFire ? 0xf97316 : 0x475569,
                emissive: isFire ? 0xef4444 : 0x000000,
                emissiveIntensity: isFire ? 0.9 : 0,
                transparent: true,
                opacity: isFire ? 0.95 : 0.48,
                roughness: 0.9,
              })
            );
            const wp = handle.group.position;
            pm.position.set(
              wp.x + (Math.random() - 0.5) * 0.9,
              handle.height + 0.1,
              wp.z + (Math.random() - 0.5) * 0.9
            );
            objs.particlesGroup.add(pm);
            objs.particles.push({
              mesh: pm,
              vx: (Math.random() - 0.5) * 0.5,
              vy: isFire ? 2.1 : 1.2,
              vz: (Math.random() - 0.5) * 0.5,
              life: 0,
              maxLife: isFire ? 0.72 : 1.45,
              kind: isFire ? 'fire' : 'smoke',
            });
          }
        }

        // REAL 3D DDoS HOSTILE ATTACK SWARM RAINING IN FROM OUTSIDE THE CITY!
        if (st.isPlaying && st.metrics.ddosActive) {
          attackAcc += dt * 18;
          const wafNode = st.nodes.find(
            (n) =>
              (n.type === 'waf' || n.type === 'guardrail') &&
              st.metrics.nodeStates[n.id]?.status !== 'offline'
          );
          const targetNode =
            wafNode ??
            st.nodes.find((n) => n.type === 'alb' || n.type === 'apigw' || n.type === 'ec2') ??
            st.nodes[0];

          if (targetNode) {
            const targetPos = gridToWorld(targetNode.gx, targetNode.gy);
            targetPos.y = wafNode ? 1.8 : 1.5;

            while (attackAcc >= 1) {
              attackAcc -= 1;
              const angle = Math.PI * 0.65 + (Math.random() - 0.5) * 1.4;
              const start = new THREE.Vector3(
                targetPos.x + Math.cos(angle) * 16,
                5.5 + Math.random() * 4.5,
                targetPos.z + Math.sin(angle) * 14
              );
              const bolt = new THREE.Mesh(
                boltGeo,
                new THREE.MeshBasicMaterial({ color: 0xef4444 })
              );
              bolt.position.copy(start);
              bolt.lookAt(targetPos);
              objs.packetsGroup.add(bolt);
              objs.attackBolts.push({
                mesh: bolt,
                start,
                target: targetPos.clone().add(
                  new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 1.2)
                ),
                progress: 0,
                speed: 1.5 + Math.random() * 0.9,
                blockedByWaf: Boolean(wafNode),
              });
            }
          }
        }

        // Advance DDoS bolts & shatter into sparks on WAF shield impact!
        for (let i = objs.attackBolts.length - 1; i >= 0; i--) {
          const b = objs.attackBolts[i];
          if (st.isPlaying) b.progress += dt * b.speed;
          if (b.progress >= 1) {
            // Burst sparks on impact (blue shield shatter if WAF blocked, crimson explosion if unshielded!)
            for (let s = 0; s < 3; s++) {
              const sp = new THREE.Mesh(
                emberGeo,
                new THREE.MeshBasicMaterial({
                  color: b.blockedByWaf ? 0x3b82f6 : 0xef4444,
                  transparent: true,
                  opacity: 0.95,
                })
              );
              sp.position.copy(b.target);
              objs.particlesGroup.add(sp);
              objs.particles.push({
                mesh: sp,
                vx: (Math.random() - 0.5) * 3.8,
                vy: 1.2 + Math.random() * 2.5,
                vz: (Math.random() - 0.5) * 3.8,
                life: 0,
                maxLife: 0.45,
                kind: 'shield',
              });
            }
            objs.packetsGroup.remove(b.mesh);
            (b.mesh.material as THREE.Material).dispose();
            objs.attackBolts.splice(i, 1);
          } else {
            b.mesh.position.lerpVectors(b.start, b.target, b.progress);
          }
        }

        // Update conduit colors (turn blazing crimson under DDoS meltdown or overload!)
        for (const [, ec] of objs.edgeCurves) {
          const dstRt = st.metrics.nodeStates[ec.edge.to];
          const srcRt = st.metrics.nodeStates[ec.edge.from];
          const mat = ec.tube.material as THREE.MeshStandardMaterial;
          if (ec.edge.kind === 'fallback') {
            const active = Boolean(dstRt && dstRt.rps > 0.3);
            mat.color.setHex(active ? 0x10b981 : 0x94a3b8);
            mat.opacity = active ? 0.92 : 0.3;
          } else if (srcRt?.status === 'critical' || dstRt?.status === 'critical') {
            mat.color.setHex(0xef4444);
            mat.opacity = 0.9;
          } else if (st.metrics.ddosActive && !st.metrics.wafProtected) {
            mat.color.setHex(0xef4444);
            mat.opacity = 0.85;
          } else {
            mat.color.setHex(0x5b6cff);
            mat.opacity = 0.58;
          }
        }

        // Traffic packets — dramatically denser during 10x Spike!
        if (st.isPlaying) {
          const rateBoost = Math.min(60, 10 + st.metrics.totalRps * 0.16);
          spawnAcc += dt * rateBoost;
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

              let pColor = 0x5b6cff;
              if (ec.edge.kind === 'fallback') pColor = 0x10b981;
              else if (
                (dstRt && (dstRt.throttledRate > 0.1 || dstRt.errorRate > 0.15)) ||
                (st.metrics.ddosActive && !st.metrics.wafProtected)
              )
                pColor = 0xef4444;
              else if (ec.edge.kind === 'rag') pColor = 0x0d9488;

              const pMesh = new THREE.Mesh(
                streakGeo,
                new THREE.MeshBasicMaterial({ color: pColor })
              );
              objs.packetsGroup.add(pMesh);
              objs.packets.push({
                mesh: pMesh,
                curve: ec.curve,
                progress: 0,
                speed: 0.55 + Math.random() * 0.45,
              });
            }
          }
          while (objs.packets.length > 240) {
            const old = objs.packets.shift();
            if (old) {
              objs.packetsGroup.remove(old.mesh);
              (old.mesh.material as THREE.Material).dispose();
            }
          }
        }

        for (let i = objs.packets.length - 1; i >= 0; i--) {
          const p = objs.packets[i];
          if (st.isPlaying) p.progress += dt * p.speed;
          if (p.progress >= 1) {
            objs.packetsGroup.remove(p.mesh);
            (p.mesh.material as THREE.Material).dispose();
            objs.packets.splice(i, 1);
          } else {
            p.curve.getPointAt(p.progress, p.mesh.position);
            p.curve.getTangentAt(p.progress, tmpTangent);
            p.mesh.lookAt(
              p.mesh.position.x + tmpTangent.x,
              p.mesh.position.y + tmpTangent.y,
              p.mesh.position.z + tmpTangent.z
            );
          }
        }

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
            const mat = pt.mesh.material as THREE.Material & { opacity?: number };
            if (typeof mat.opacity === 'number') {
              mat.opacity = (1 - frac) * (pt.kind === 'smoke' ? 0.45 : 0.95);
            }
            pt.mesh.scale.setScalar(pt.kind === 'smoke' ? 1 + frac * 2.0 : 1 - frac * 0.4);
          }
        }

        // Ultra-clean minimal 1-line micro-labels (NO cluttered giant boxes!)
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
              handle.height + (node.type === 'bedrock' || node.type === 'bedrock_fallback' ? 0.95 : 0.45),
              handle.group.position.z
            );
            tmpVec.project(camera);

            const sx = (tmpVec.x * 0.5 + 0.5) * w;
            const sy = (-tmpVec.y * 0.5 + 0.5) * h;
            const visible = tmpVec.z < 1 && sx > -80 && sx < w + 80 && sy > 45 && sy < h - 45;

            let alertText: string | null = null;
            let alertBg = 'bg-rose-600 text-white';
            if (status === 'offline') {
              alertText = 'OFFLINE';
            } else if (rt && rt.blockedRps > 50) {
              alertText = `SHIELDED ${rt.blockedRps}/s`;
              alertBg = 'bg-blue-600 text-white';
            } else if (rt && rt.throttledRate > 0.08) {
              alertText = `429 · ${Math.round(rt.throttledRate * 100)}%`;
            } else if (rt && status === 'critical') {
              alertText = `OVERLOAD ${Math.round(rt.utilization * 100)}%`;
            } else if (node.type === 'bedrock_fallback' && rt && rt.rps > 0.3) {
              alertText = 'FAILOVER';
              alertBg = 'bg-emerald-600 text-white';
            }

            nextLabels.push({
              id: node.id,
              shortLabel: AWS_SERVICE_CATALOG[node.type].shortLabel,
              cost: rt && rt.monthlyCost > 0 ? formatMoney(rt.monthlyCost) : '',
              color: AWS_SERVICE_CATALOG[node.type].color,
              alertText,
              alertBg,
              x: sx,
              y: sy,
              visible,
              selected: st.selectedNodeId === node.id,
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
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onConnectNodes, onPlaceNode, onSelectNode]);

  // 2. Sync Nodes & Edges
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;

    while (objs.buildingsGroup.children.length > 0) {
      objs.buildingsGroup.remove(objs.buildingsGroup.children[0]);
    }
    objs.buildingHandles.clear();

    for (const node of nodes) {
      const handle = buildClayBuilding(node);
      objs.buildingsGroup.add(handle.group);
      objs.buildingHandles.set(node.id, handle);
    }

    while (objs.edgesGroup.children.length > 0) {
      objs.edgesGroup.remove(objs.edgesGroup.children[0]);
    }
    while (objs.packetsGroup.children.length > 0) {
      objs.packetsGroup.remove(objs.packetsGroup.children[0]);
    }
    objs.edgeCurves.clear();
    objs.packets = [];
    objs.attackBolts = [];

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    for (const edge of edges) {
      const src = nodeMap.get(edge.from);
      const dst = nodeMap.get(edge.to);
      if (!src || !dst) continue;

      const p1 = gridToWorld(src.gx, src.gy);
      const p2 = gridToWorld(dst.gx, dst.gy);
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      const arcHeight = edge.kind === 'fallback' ? 1.4 : edge.kind === 'rag' ? 0.78 : 0.34;
      p1.y = 0.2;
      p2.y = 0.2;
      mid.y = arcHeight;

      const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
      const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.042, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: edge.kind === 'fallback' ? 0x10b981 : 0x5b6cff,
        transparent: true,
        opacity: 0.56,
        roughness: 0.3,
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

      {/* Ultra-Clean Minimal 1-Line Micro-Tags (Zero Clutter!) */}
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
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-extrabold tracking-tight shadow-md ${lb.alertBg}`}
                >
                  {lb.alertText}
                </span>
              )}
              <div
                className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 shadow-sm backdrop-blur-md ${
                  lb.selected
                    ? 'border-[#5B6CFF] bg-white text-slate-900 ring-2 ring-[#5B6CFF]/25'
                    : 'border-white/90 bg-white/85 text-slate-800'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: lb.color }}
                />
                <span className="whitespace-nowrap text-[10px] font-bold tracking-tight">
                  {lb.shortLabel}
                </span>
                {lb.selected && lb.cost && (
                  <span className="font-mono text-[10px] font-semibold text-slate-500">
                    {lb.cost}
                  </span>
                )}
              </div>
            </div>
          ) : null
        )}
      </div>

      {/* Left Vertical Icon Rail */}
      <div className="glass-card pointer-events-auto fixed top-1/2 left-4 z-20 flex -translate-y-1/2 flex-col gap-1.5 rounded-2xl p-1.5">
        <button
          onClick={() => setAutoOrbit((v) => !v)}
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
            autoOrbit
              ? 'bg-[#5B6CFF] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-900'
          }`}
          title="360° Orbit"
        >
          <Rotate3d className={`h-4 w-4 ${autoOrbit ? 'animate-spin' : ''}`} />
        </button>
        <button
          onClick={() => cameraApiRef.current?.setView('iso')}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold text-slate-600 transition hover:bg-slate-900/5 hover:text-slate-900"
          title="Isometric View"
        >
          Iso
        </button>
        <button
          onClick={() => cameraApiRef.current?.setView('cinematic')}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-900/5 hover:text-slate-900"
          title="Low Angle"
        >
          <Camera className="h-4 w-4" />
        </button>
        <button
          onClick={() => cameraApiRef.current?.setView('top')}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-900/5 hover:text-slate-900"
          title="Top View"
        >
          <Compass className="h-4 w-4" />
        </button>
        <div className="mx-1.5 my-0.5 h-px bg-slate-200" />
        <button
          onClick={() => setDarkMode((d) => !d)}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-900/5 hover:text-slate-900"
          title={darkMode ? 'Light Clay Mode' : 'Dark Spatial Mode'}
        >
          {darkMode ? <Sun className="h-4 w-4 text-amber-500" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
};
