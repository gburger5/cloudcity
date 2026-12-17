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
  label: string;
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

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  kind: 'fire' | 'smoke';
}

interface BuildingHandle {
  group: THREE.Group;
  type: NodeType;
  height: number;
  accentMeshes: THREE.Mesh[];
  spinParts: THREE.Object3D[];
  bobParts: { obj: THREE.Object3D; baseY: number }[];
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
  if (cost >= 1_000_000) return `$${(cost / 1_000_000).toFixed(2)}M/mo`;
  if (cost >= 1_000) return `$${(cost / 1_000).toFixed(1)}K/mo`;
  return `$${Math.round(cost)}/mo`;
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
    new THREE.BoxGeometry(0.48, 0.12, 0.48),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })
  );
  planter.position.y = 0.06;
  planter.castShadow = true;
  g.add(planter);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.06, 0.34, 8),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 })
  );
  trunk.position.y = 0.24;
  g.add(trunk);

  const foliage = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0x6ee7b7, roughness: 0.82, metalness: 0.02 })
  );
  foliage.scale.set(1, 1.3, 1);
  foliage.position.y = 0.62;
  foliage.castShadow = true;
  g.add(foliage);

  g.position.set(x, 0, z);
  return g;
}

/**
 * Builds a VeloHub-inspired matte architectural clay + soft-glass 3D building
 * with crisp proportions, soft periwinkle shadows, and restrained semantic accents.
 */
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

  // Soft matte porcelain/clay architectural materials (VeloHub Dribbble signature!)
  const clayMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7fc,
    roughness: 0.72,
    metalness: 0.05,
  });

  const slateMat = new THREE.MeshStandardMaterial({
    color: 0xd9e2f2,
    roughness: 0.65,
    metalness: 0.12,
  });

  const windowWallMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    roughness: 0.42,
    metalness: 0.15,
  });

  const frostedGlassMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone().lerp(new THREE.Color(0xffffff), 0.55),
    transparent: true,
    opacity: 0.62,
    roughness: 0.15,
    metalness: 0.05,
    clearcoat: 0.8,
  });

  const makeAccentMat = () =>
    new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: 0.28,
      roughness: 0.35,
      metalness: 0.15,
    });

  const accentMeshes: THREE.Mesh[] = [];
  const spinParts: THREE.Object3D[] = [];
  const bobParts: { obj: THREE.Object3D; baseY: number }[] = [];

  // Clean chamfered porcelain plinth pad
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.82, 0.14, CELL * 0.82), clayMat);
  plinth.position.y = 0.07;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // Crisp colored service accent strip on front curb
  const curb = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.54, 0.05, 0.07), makeAccentMat());
  curb.position.set(0, 0.15, CELL * 0.39);
  group.add(curb);
  accentMeshes.push(curb);

  // Selection / status halo ring on ground
  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(CELL * 0.46, CELL * 0.52, 48),
    new THREE.MeshBasicMaterial({
      color: 0x5b6cff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    })
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.02;
  group.add(selectionRing);

  let topHeight = 2.8;

  if (node.type === 'bedrock' || node.type === 'bedrock_fallback') {
    topHeight = node.type === 'bedrock' ? 5.2 : 4.3;
    const podium = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 1.85), slateMat);
    podium.position.y = 0.42;
    podium.castShadow = true;
    podium.receiveShadow = true;
    group.add(podium);

    const lowerH = (topHeight - 1.2) * 0.6;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.44, lowerH, 1.44), windowWallMat);
    lower.position.y = 0.7 + lowerH / 2;
    lower.castShadow = true;
    group.add(lower);

    const upperH = (topHeight - 1.2) * 0.42;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.08, upperH, 1.08), windowWallMat);
    upper.position.y = 0.7 + lowerH + upperH / 2;
    upper.castShadow = true;
    group.add(upper);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 1.16), clayMat);
    cap.position.y = topHeight - 0.42;
    group.add(cap);

    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), makeAccentMat());
    crystal.position.y = topHeight + 0.25;
    crystal.castShadow = true;
    group.add(crystal);
    accentMeshes.push(crystal);
    spinParts.push(crystal);
    bobParts.push({ obj: crystal, baseY: topHeight + 0.25 });

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.032, 12, 48), makeAccentMat());
    ring.rotation.x = Math.PI / 2.2;
    ring.position.y = topHeight + 0.25;
    group.add(ring);
    accentMeshes.push(ring);
    spinParts.push(ring);
  } else if (node.type === 'ec2') {
    topHeight = 3.4;
    const towers = [
      [-0.48, -0.22, 2.9, 0.7],
      [0.46, -0.14, 2.4, 0.66],
      [0.04, 0.45, 1.95, 0.64],
    ];
    for (const [ox, oz, h, w] of towers) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), windowWallMat);
      t.position.set(ox, 0.14 + h / 2, oz);
      t.castShadow = true;
      group.add(t);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.1, w + 0.04), clayMat);
      roof.position.set(ox, 0.14 + h, oz);
      group.add(roof);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.26), frostedGlassMat);
    bridge.position.set(0, 1.75, -0.18);
    group.add(bridge);
  } else if (node.type === 'alb') {
    topHeight = 2.5;
    const hall = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.25, 1.42), windowWallMat);
    hall.position.y = 0.78;
    hall.castShadow = true;
    group.add(hall);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.18, 1.62), clayMat);
    canopy.position.y = 1.48;
    canopy.castShadow = true;
    group.add(canopy);

    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.06, 12, 36, Math.PI),
      makeAccentMat()
    );
    arch.position.y = 1.56;
    group.add(arch);
    accentMeshes.push(arch);
  } else if (node.type === 'ecs') {
    topHeight = 3.7;
    for (let i = 0; i < 3; i++) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.72, 1.42), windowWallMat);
      pod.position.y = 0.68 + i * 0.94;
      pod.castShadow = true;
      group.add(pod);

      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 1.52), clayMat);
      slab.position.y = 1.08 + i * 0.94;
      group.add(slab);
    }
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 1.0), makeAccentMat());
    topStrip.position.y = 3.15;
    group.add(topStrip);
    accentMeshes.push(topStrip);
  } else if (node.type === 'compute') {
    topHeight = 3.3;
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.7, 1.3), windowWallMat);
    core.position.y = 1.5;
    core.castShadow = true;
    group.add(core);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 1.4), clayMat);
    roof.position.y = 2.9;
    group.add(roof);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 0.75), makeAccentMat());
    crown.position.y = 3.04;
    group.add(crown);
    accentMeshes.push(crown);
  } else if (node.type === 'cache') {
    topHeight = 2.7;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.34, 1.58), slateMat);
    base.position.y = 0.31;
    group.add(base);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.58, 1.32), frostedGlassMat);
    glass.position.y = 1.3;
    group.add(glass);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), makeAccentMat());
    core.position.y = 1.32;
    group.add(core);
    accentMeshes.push(core);
    spinParts.push(core);
    bobParts.push({ obj: core, baseY: 1.32 });

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 1.5), clayMat);
    roof.position.y = 2.18;
    roof.castShadow = true;
    group.add(roof);
  } else if (node.type === 'guardrail' || node.type === 'waf') {
    topHeight = 3.0;
    for (const ox of [-0.64, 0.64]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 2.5, 1.28), clayMat);
      pylon.position.set(ox, 1.4, 0);
      pylon.castShadow = true;
      group.add(pylon);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 1.38), slateMat);
    top.position.y = 2.74;
    top.castShadow = true;
    group.add(top);

    const shield = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 2.15), frostedGlassMat);
    shield.position.y = 1.4;
    group.add(shield);

    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.045, 0.045), makeAccentMat());
      bar.position.y = 0.72 + i * 0.65;
      group.add(bar);
      accentMeshes.push(bar);
    }
  } else if (node.type === 'opensearch') {
    topHeight = 3.1;
    const silos = [
      [-0.46, -0.32, 2.3],
      [0.46, -0.32, 2.8],
      [0, 0.46, 2.0],
    ];
    for (const [ox, oz, h] of silos) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, h, 6), clayMat);
      cyl.position.set(ox, 0.14 + h / 2, oz);
      cyl.castShadow = true;
      group.add(cyl);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.12, 6), makeAccentMat());
      cap.position.set(ox, 0.14 + h, oz);
      group.add(cap);
      accentMeshes.push(cap);
    }
  } else if (node.type === 'aurora' || node.type === 'dynamodb') {
    topHeight = 2.7;
    const tiers = node.type === 'aurora' ? 3 : 2;
    for (let i = 0; i < tiers; i++) {
      const y = 0.48 + i * 0.7;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.84, 0.54, 32), clayMat);
      drum.position.y = y;
      drum.castShadow = true;
      group.add(drum);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.035, 10, 48), makeAccentMat());
      collar.rotation.x = Math.PI / 2;
      collar.position.y = y + 0.28;
      group.add(collar);
      accentMeshes.push(collar);
    }
  } else if (node.type === 's3') {
    topHeight = 2.6;
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.88, 1.3, 24), clayMat);
    vault.position.y = 0.8;
    vault.castShadow = true;
    group.add(vault);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.78, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      frostedGlassMat
    );
    dome.position.y = 1.45;
    group.add(dome);

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.04, 10, 36), makeAccentMat());
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.45;
    group.add(band);
    accentMeshes.push(band);
  } else if (node.type === 'sqs') {
    topHeight = 1.8;
    for (let i = -1; i <= 1; i++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 1.4), clayMat);
      slot.position.set(i * 0.54, 0.52, 0);
      slot.castShadow = true;
      group.add(slot);

      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 1.2), makeAccentMat());
      bar.position.set(i * 0.54, 0.92, 0);
      group.add(bar);
      accentMeshes.push(bar);
    }
  } else if (node.type === 'users') {
    topHeight = 2.4;
    const outer = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.06, 14, 48), makeAccentMat());
    outer.position.y = 1.24;
    outer.castShadow = true;
    group.add(outer);
    accentMeshes.push(outer);
    spinParts.push(outer);
  } else if (node.type === 'cdn') {
    topHeight = 3.6;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.74, 2.75, 12), clayMat);
    spire.position.y = 1.52;
    spire.castShadow = true;
    group.add(spire);

    const sat = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.04, 12, 48), makeAccentMat());
    sat.rotation.x = Math.PI / 2.3;
    sat.position.y = 2.62;
    group.add(sat);
    accentMeshes.push(sat);
    spinParts.push(sat);
  } else {
    topHeight = 3.0;
    const hub = new THREE.Mesh(new THREE.BoxGeometry(1.48, 2.35, 1.48), windowWallMat);
    hub.position.y = 1.32;
    hub.castShadow = true;
    group.add(hub);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.16, 1.58), clayMat);
    roof.position.y = 2.58;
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
    particles: Particle3D[];
  } | null>(null);

  useEffect(() => {
    cameraApiRef.current?.setDark(darkMode);
  }, [darkMode]);

  // 1. Initialize Soft Global-Illumination Matte Clay Three.js Scene (VeloHub Dribbble Aesthetic)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeaf0fa);
    scene.fog = new THREE.FogExp2(0xeaf0fa, 0.0085);

    const width = container.clientWidth;
    const height = container.clientHeight;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 240);
    camera.position.set(20.5, 16.5, 22.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 10;
    controls.maxDistance = 56;
    controls.target.set(0.4, 0.8, 0);
    controls.autoRotateSpeed = 0.55;

    // Soft VeloHub Studio Global Illumination (periwinkle sky fill + warm directional key)
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd8f0, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.55);
    keyLight.position.set(18, 32, 20);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 90;
    keyLight.shadow.camera.left = -26;
    keyLight.shadow.camera.right = 26;
    keyLight.shadow.camera.top = 26;
    keyLight.shadow.camera.bottom = -26;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa5b4fc, 0.65);
    rimLight.position.set(-22, 18, -16);
    scene.add(rimLight);

    cameraApiRef.current = {
      setView: (mode) => {
        if (mode === 'iso') {
          camera.position.set(20.5, 16.5, 22.5);
          controls.target.set(0.4, 0.8, 0);
        } else if (mode === 'cinematic') {
          camera.position.set(17, 7.2, 19.5);
          controls.target.set(0.8, 1.6, 0);
        } else {
          camera.position.set(0, 34, 6);
          controls.target.set(0, 0, 0);
        }
        controls.update();
      },
      setDark: (isDark) => {
        if (isDark) {
          scene.background = new THREE.Color(0x0d1118);
          scene.fog = new THREE.FogExp2(0x0d1118, 0.011);
          hemi.color.setHex(0x8ba3c7);
          hemi.groundColor.setHex(0x111827);
          hemi.intensity = 0.85;
          keyLight.intensity = 1.15;
        } else {
          scene.background = new THREE.Color(0xeaf0fa);
          scene.fog = new THREE.FogExp2(0xeaf0fa, 0.0085);
          hemi.color.setHex(0xffffff);
          hemi.groundColor.setHex(0xcbd8f0);
          hemi.intensity = 1.35;
          keyLight.intensity = 1.55;
        }
      },
    };

    // Sculpted Matte Porcelain Diorama Island Baseplate
    const boardW = GRID_COLS * CELL + 2.4;
    const boardD = GRID_ROWS * CELL + 2.4;
    const groundTex = createClayGroundTexture();
    const topMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.78,
      metalness: 0.04,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      color: 0xd0dbf0,
      roughness: 0.65,
      metalness: 0.08,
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

    // Subtle soft ground shadow plane underneath island
    const shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(boardW + 6, boardD + 6),
      new THREE.MeshBasicMaterial({
        color: 0xc2d0ea,
        transparent: true,
        opacity: 0.35,
      })
    );
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = -0.85;
    scene.add(shadowCatcher);

    // Courtyard trees around diorama perimeter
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

    const streakGeo = new THREE.CapsuleGeometry(0.055, 0.36, 6, 10);
    streakGeo.rotateX(Math.PI / 2);
    const smokeGeo = new THREE.SphereGeometry(0.22, 10, 10);
    const emberGeo = new THREE.OctahedronGeometry(0.09, 0);

    let animId = 0;
    let lastTime = performance.now();
    let spawnAcc = 0;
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
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);

        for (const node of st.nodes) {
          const handle = objs.buildingHandles.get(node.id);
          if (!handle) continue;
          const rt = st.metrics.nodeStates[node.id];
          const status = rt?.status ?? 'healthy';
          const isSel = st.selectedNodeId === node.id || st.connectSourceId === node.id;

          if (st.isPlaying && status !== 'offline') {
            for (const sp of handle.spinParts) sp.rotation.y += dt * 0.85;
            for (const bp of handle.bobParts) {
              bp.obj.position.y = bp.baseY + Math.sin(now * 0.0035 + node.gx) * 0.1;
            }
          }

          const ringMat = handle.selectionRing.material as THREE.MeshBasicMaterial;
          if (isSel) {
            ringMat.color.setHex(0x5b6cff);
            ringMat.opacity = 0.85;
          } else if (status === 'critical') {
            ringMat.color.setHex(0xef4444);
            ringMat.opacity = 0.45 + pulse * 0.45;
          } else if (node.type === 'bedrock_fallback' && rt && rt.rps > 0.3) {
            ringMat.color.setHex(0x10b981);
            ringMat.opacity = 0.5 + pulse * 0.3;
          } else {
            ringMat.opacity = 0;
          }

          for (const am of handle.accentMeshes) {
            const mat = am.material as THREE.MeshStandardMaterial;
            if (status === 'offline') {
              mat.color.setHex(0x94a3b8);
              mat.emissiveIntensity = 0;
            } else if (status === 'critical') {
              mat.color.setHex(0xef4444);
              mat.emissive.setHex(0xef4444);
              mat.emissiveIntensity = 0.55 + pulse * 0.45;
            } else {
              mat.color.copy(handle.baseColor);
              mat.emissive.copy(handle.baseColor);
              mat.emissiveIntensity = 0.25;
            }
          }

          if (st.isPlaying && rt && status === 'critical' && Math.random() < 0.35) {
            const isFire = Math.random() < 0.5;
            const pm = new THREE.Mesh(
              isFire ? emberGeo : smokeGeo,
              new THREE.MeshStandardMaterial({
                color: isFire ? 0xf97316 : 0x64748b,
                emissive: isFire ? 0xef4444 : 0x000000,
                emissiveIntensity: isFire ? 0.8 : 0,
                transparent: true,
                opacity: isFire ? 0.95 : 0.4,
                roughness: 0.9,
              })
            );
            const wp = handle.group.position;
            pm.position.set(
              wp.x + (Math.random() - 0.5) * 0.8,
              handle.height + 0.1,
              wp.z + (Math.random() - 0.5) * 0.8
            );
            objs.particlesGroup.add(pm);
            objs.particles.push({
              mesh: pm,
              vx: (Math.random() - 0.5) * 0.45,
              vy: isFire ? 1.8 : 1.1,
              vz: (Math.random() - 0.5) * 0.45,
              life: 0,
              maxLife: isFire ? 0.7 : 1.4,
              kind: isFire ? 'fire' : 'smoke',
            });
          }
        }

        // Update conduit materials
        for (const [, ec] of objs.edgeCurves) {
          const dstRt = st.metrics.nodeStates[ec.edge.to];
          const srcRt = st.metrics.nodeStates[ec.edge.from];
          const mat = ec.tube.material as THREE.MeshStandardMaterial;
          if (ec.edge.kind === 'fallback') {
            const active = Boolean(dstRt && dstRt.rps > 0.3);
            mat.color.setHex(active ? 0x10b981 : 0x94a3b8);
            mat.opacity = active ? 0.9 : 0.32;
          } else if (srcRt?.status === 'critical' || dstRt?.status === 'critical') {
            mat.color.setHex(0xef4444);
            mat.opacity = 0.85;
          } else {
            mat.color.setHex(0x5b6cff);
            mat.opacity = 0.55;
          }
        }

        // Spawn crisp directional data packets
        if (st.isPlaying) {
          spawnAcc += dt * Math.min(32, 8 + st.metrics.totalRps * 0.28);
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
              if (Math.random() > 0.45) continue;

              let pColor = 0x5b6cff;
              if (ec.edge.kind === 'fallback') pColor = 0x10b981;
              else if (dstRt && (dstRt.throttledRate > 0.1 || dstRt.errorRate > 0.2)) pColor = 0xef4444;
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
                speed: 0.45 + Math.random() * 0.4,
              });
            }
          }
          while (objs.packets.length > 150) {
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
            const mat = pt.mesh.material as THREE.MeshStandardMaterial;
            mat.opacity = (1 - frac) * (pt.kind === 'smoke' ? 0.4 : 0.95);
            pt.mesh.scale.setScalar(pt.kind === 'smoke' ? 1 + frac * 2.0 : 1 - frac * 0.35);
          }
        }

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
              handle.height + (node.type === 'bedrock' || node.type === 'bedrock_fallback' ? 0.95 : 0.55),
              handle.group.position.z
            );
            tmpVec.project(camera);

            const sx = (tmpVec.x * 0.5 + 0.5) * w;
            const sy = (-tmpVec.y * 0.5 + 0.5) * h;
            const visible = tmpVec.z < 1 && sx > -80 && sx < w + 80 && sy > 45 && sy < h - 45;

            let alertText: string | null = null;
            let alertBg = 'bg-rose-500 text-white';
            if (status === 'offline') alertText = 'OFFLINE';
            else if (rt && rt.throttledRate > 0.08)
              alertText = `429 · ${Math.round(rt.throttledRate * 100)}%`;
            else if (rt && status === 'critical')
              alertText = `OVERLOAD ${Math.round(rt.utilization * 100)}%`;
            else if (node.type === 'bedrock_fallback' && rt && rt.rps > 0.3) {
              alertText = 'FAILOVER';
              alertBg = 'bg-emerald-500 text-white';
            }

            nextLabels.push({
              id: node.id,
              label: node.label,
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

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    for (const edge of edges) {
      const src = nodeMap.get(edge.from);
      const dst = nodeMap.get(edge.to);
      if (!src || !dst) continue;

      const p1 = gridToWorld(src.gx, src.gy);
      const p2 = gridToWorld(dst.gx, dst.gy);
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      const arcHeight = edge.kind === 'fallback' ? 1.4 : edge.kind === 'rag' ? 0.78 : 0.34;
      p1.y = 0.18;
      p2.y = 0.18;
      mid.y = arcHeight;

      const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
      const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.038, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: edge.kind === 'fallback' ? 0x10b981 : 0x5b6cff,
        transparent: true,
        opacity: 0.52,
        roughness: 0.35,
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

      {/* VeloHub-Style Frosted Spatial Callout Pins with Radar Halo Dots */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        {labels.map((lb) =>
          lb.visible ? (
            <div
              key={lb.id}
              style={{
                transform: `translate(-50%, -100%) translate3d(${lb.x}px, ${lb.y}px, 0)`,
              }}
              className="absolute top-0 left-0 flex flex-col items-center will-change-transform"
            >
              {lb.alertText && (
                <span
                  className={`mb-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide shadow-sm ${lb.alertBg}`}
                >
                  {lb.alertText}
                </span>
              )}
              <div
                className={`glass-card flex items-center gap-2 rounded-xl px-2.5 py-1 transition ${
                  lb.selected
                    ? 'ring-2 ring-[#5B6CFF]'
                    : lb.status === 'critical'
                      ? 'ring-2 ring-rose-500'
                      : ''
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: lb.color }}
                />
                <div className="leading-tight">
                  <div className="whitespace-nowrap text-[11px] font-semibold text-slate-900">
                    {lb.label}
                  </div>
                  {lb.cost && (
                    <div className="font-mono text-[10px] font-semibold tabular-nums text-slate-500">
                      {lb.cost}
                    </div>
                  )}
                </div>
              </div>
              {/* Hairline pin stem + radar halo dot */}
              <div className="h-2.5 w-px bg-slate-400/60" />
              <div
                className="flex h-3.5 w-3.5 items-center justify-center rounded-full"
                style={{ backgroundColor: `${lb.color}33` }}
              >
                <span
                  className="h-2 w-2 rounded-full ring-2 ring-white"
                  style={{ backgroundColor: lb.color }}
                />
              </div>
            </div>
          ) : null
        )}
      </div>

      {/* VeloHub-Style Vertical Floating Left Icon Rail */}
      <div className="glass-card pointer-events-auto fixed top-1/2 left-4 z-20 flex -translate-y-1/2 flex-col gap-1.5 rounded-2xl p-1.5">
        <button
          onClick={() => setAutoOrbit((v) => !v)}
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
            autoOrbit
              ? 'bg-[#5B6CFF] text-white shadow-sm'
              : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-900'
          }`}
          title="360° Cinematic Orbit"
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
          title="Low Architectural Angle"
        >
          <Camera className="h-4 w-4" />
        </button>
        <button
          onClick={() => cameraApiRef.current?.setView('top')}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-900/5 hover:text-slate-900"
          title="Top-Down Map"
        >
          <Compass className="h-4 w-4" />
        </button>
        <div className="mx-1.5 my-0.5 h-px bg-slate-200" />
        <button
          onClick={() => setDarkMode((d) => !d)}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-900/5 hover:text-slate-900"
          title={darkMode ? 'Switch to Matte Clay Light' : 'Switch to Dark Spatial Mode'}
        >
          {darkMode ? <Sun className="h-4 w-4 text-amber-500" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
};
