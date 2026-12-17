import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Camera, Compass, Rotate3d } from 'lucide-react';
import type {
  CityEdge,
  CityNode,
  NodeRuntimeState,
  NodeType,
  SimMetrics,
} from '../types/city';
import { AWS_SERVICE_CATALOG, BEDROCK_MODELS } from '../engine/models';
import { createBuildingFacadeTexture, createCityFloorTexture } from '../engine/textures';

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
  sublabel: string;
  cost: string;
  alertText: string | null;
  alertClass: string;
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

// Cache procedural textures per accent hex
const facadeCache = new Map<string, { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture }>();
function getFacade(hex: string) {
  let entry = facadeCache.get(hex);
  if (!entry) {
    entry = createBuildingFacadeTexture(hex);
    facadeCache.set(hex, entry);
  }
  return entry;
}

function buildGodTierBuilding(node: CityNode): BuildingHandle {
  const group = new THREE.Group();
  group.userData.nodeId = node.id;

  const spec = AWS_SERVICE_CATALOG[node.type];
  let hexColor = spec.color;
  if ((node.type === 'bedrock' || node.type === 'bedrock_fallback') && node.config.model) {
    hexColor = BEDROCK_MODELS[node.config.model].accentColor;
  }

  const baseColor = new THREE.Color(hexColor);
  const facade = getFacade(hexColor);

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x161f33,
    metalness: 0.85,
    roughness: 0.24,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x0b101d,
    metalness: 0.9,
    roughness: 0.28,
  });

  const curtainWallMat = new THREE.MeshStandardMaterial({
    map: facade.map,
    emissiveMap: facade.emissiveMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.95,
    metalness: 0.72,
    roughness: 0.18,
  });

  const glassShellMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone().multiplyScalar(0.75),
    emissive: baseColor,
    emissiveIntensity: 0.22,
    transparent: true,
    opacity: 0.42,
    roughness: 0.06,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });

  const makeNeonMat = (intensity = 1.8) =>
    new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: intensity,
      metalness: 0.2,
      roughness: 0.15,
      toneMapped: false, // Allows real HDR UnrealBloom!
    });

  const accentMeshes: THREE.Mesh[] = [];
  const spinParts: THREE.Object3D[] = [];
  const bobParts: { obj: THREE.Object3D; baseY: number }[] = [];

  // Precision chamfered architectural foundation plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(CELL * 0.84, 0.18, CELL * 0.84), darkSteelMat);
  plinth.position.y = 0.09;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // Thin glowing perimeter accent trim on foundation
  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(CELL * 0.86, 0.035, CELL * 0.86),
    makeNeonMat(1.1)
  );
  trim.position.y = 0.18;
  group.add(trim);
  accentMeshes.push(trim);

  // Selection / status halo ring
  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(CELL * 0.48, CELL * 0.54, 48),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    })
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.03;
  group.add(selectionRing);

  let topHeight = 3.0;

  if (node.type === 'bedrock' || node.type === 'bedrock_fallback') {
    // Monumental Architectural AI Skyscraper Monolith
    topHeight = node.type === 'bedrock' ? 5.6 : 4.7;

    // Stepped podium
    const podium = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.7, 1.85), titaniumMat);
    podium.position.y = 0.52;
    podium.castShadow = true;
    podium.receiveShadow = true;
    group.add(podium);

    // Main glass curtain-wall skyscraper shaft
    const shaftH = topHeight - 1.4;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.38, shaftH, 1.38), curtainWallMat);
    shaft.position.y = 0.85 + shaftH / 2;
    shaft.castShadow = true;
    group.add(shaft);

    // 4 brushed titanium corner structural buttresses + glowing HDR plasma channels
    for (const [ox, oz] of [
      [-0.72, -0.72],
      [0.72, -0.72],
      [-0.72, 0.72],
      [0.72, 0.72],
    ]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, shaftH + 0.15, 0.14), titaniumMat);
      rib.position.set(ox, 0.85 + shaftH / 2, oz);
      group.add(rib);

      const glowStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, shaftH - 0.1, 0.055),
        makeNeonMat(2.2)
      );
      glowStrip.position.set(ox * 1.04, 0.85 + shaftH / 2, oz * 1.04);
      group.add(glowStrip);
      accentMeshes.push(glowStrip);
    }

    // Rooftop crown deck
    const crownDeck = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.22, 1.52), darkSteelMat);
    crownDeck.position.y = topHeight - 0.45;
    group.add(crownDeck);

    // Hovering neural core diamond + twin precision orbital rings
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), makeNeonMat(2.4));
    crystal.position.y = topHeight + 0.35;
    group.add(crystal);
    accentMeshes.push(crystal);
    spinParts.push(crystal);
    bobParts.push({ obj: crystal, baseY: topHeight + 0.35 });

    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.028, 12, 48), makeNeonMat(2.0));
    ringA.rotation.x = Math.PI / 2.2;
    ringA.position.y = topHeight + 0.35;
    group.add(ringA);
    accentMeshes.push(ringA);
    spinParts.push(ringA);
  } else if (node.type === 'ecs') {
    // Amazon ECS Fargate: Exposed Steel Exoskeleton Housing Stacked Illuminated Container Pods
    topHeight = 3.8;
    for (const [ox, oz] of [
      [-0.76, -0.76],
      [0.76, -0.76],
      [-0.76, 0.76],
      [0.76, 0.76],
    ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.3, 0.1), titaniumMat);
      col.position.set(ox, 1.85, oz);
      col.castShadow = true;
      group.add(col);
    }
    // 3 stacked container modules
    for (let i = 0; i < 3; i++) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.72, 1.36), curtainWallMat);
      pod.position.y = 0.7 + i * 0.96;
      pod.castShadow = true;
      group.add(pod);

      const led = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.05, 1.42), makeNeonMat(1.8));
      led.position.y = 1.08 + i * 0.96;
      group.add(led);
      accentMeshes.push(led);
    }
    // Rooftop cap
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 1.68), darkSteelMat);
    roof.position.y = 3.55;
    group.add(roof);
  } else if (node.type === 'compute') {
    // AWS Lambda: Angular Brushed-Steel Compute Blade Tower
    topHeight = 3.6;
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.3, 3.0, 1.3), curtainWallMat);
    core.position.y = 1.7;
    core.castShadow = true;
    group.add(core);

    // Vertical heat-sink fins
    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.8, 1.56), titaniumMat);
      fin.position.set(i * 0.28, 1.7, 0);
      group.add(fin);
    }
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.9), makeNeonMat(2.2));
    beacon.position.y = 3.32;
    group.add(beacon);
    accentMeshes.push(beacon);
  } else if (node.type === 'cache') {
    // Amazon ElastiCache (Redis): Glass Cryo-Vault with Spinning Memory Crystal
    topHeight = 2.9;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.42, 1.65), titaniumMat);
    base.position.y = 0.4;
    group.add(base);

    const glassBox = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.75, 1.38), glassShellMat);
    glassBox.position.y = 1.5;
    group.add(glassBox);

    // Sleek wireframe edges around glass vault
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.4, 1.77, 1.4)),
      new THREE.LineBasicMaterial({ color: baseColor, transparent: true, opacity: 0.75 })
    );
    wire.position.y = 1.5;
    group.add(wire);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), makeNeonMat(2.5));
    core.position.y = 1.52;
    group.add(core);
    accentMeshes.push(core);
    spinParts.push(core);
    bobParts.push({ obj: core, baseY: 1.52 });

    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.18, 1.55), darkSteelMat);
    cap.position.y = 2.48;
    group.add(cap);
  } else if (node.type === 'guardrail' || node.type === 'waf') {
    // AWS WAF / Bedrock Guardrails: Twin Brushed-Steel Security Pylons + Glowing Laser Curtain
    topHeight = 3.3;
    for (const ox of [-0.66, 0.66]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.75, 1.35), titaniumMat);
      pylon.position.set(ox, 1.55, 0);
      pylon.castShadow = true;
      group.add(pylon);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.55, 0.12), makeNeonMat(2.2));
      stripe.position.set(ox * 1.15, 1.55, 0.66);
      group.add(stripe);
      accentMeshes.push(stripe);
    }

    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.32, 1.45), darkSteelMat);
    lintel.position.y = 2.98;
    group.add(lintel);

    // Translucent laser defense sheet + glowing horizontal beams
    const field = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 2.3), glassShellMat);
    field.position.y = 1.55;
    group.add(field);

    for (let i = 0; i < 4; i++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.045, 0.045), makeNeonMat(2.4));
      beam.position.y = 0.65 + i * 0.56;
      group.add(beam);
      accentMeshes.push(beam);
    }
  } else if (node.type === 'opensearch') {
    // OpenSearch Serverless: Cluster of 3 Metallic-Teal Fluted Hexagonal Vector Silos
    topHeight = 3.3;
    const silos = [
      [-0.48, -0.35, 2.5],
      [0.48, -0.35, 3.0],
      [0, 0.48, 2.2],
    ];
    for (const [ox, oz, h] of silos) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, h, 6), curtainWallMat);
      cyl.position.set(ox, 0.2 + h / 2, oz);
      cyl.castShadow = true;
      group.add(cyl);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.032, 8, 6), makeNeonMat(2.0));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(ox, 0.2 + h, oz);
      group.add(ring);
      accentMeshes.push(ring);
    }
  } else if (node.type === 'aurora' || node.type === 'dynamodb') {
    // Amazon Aurora / DynamoDB: Armored Cylindrical Multi-Tier Data Vault
    topHeight = 2.9;
    const tiers = node.type === 'aurora' ? 3 : 2;
    for (let i = 0; i < tiers; i++) {
      const y = 0.55 + i * 0.78;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.88, 0.58, 32), titaniumMat);
      drum.position.y = y;
      drum.castShadow = true;
      group.add(drum);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.87, 0.035, 10, 48), makeNeonMat(2.0));
      collar.rotation.x = Math.PI / 2;
      collar.position.y = y + 0.3;
      group.add(collar);
      accentMeshes.push(collar);
    }
  } else if (node.type === 's3') {
    // Amazon S3: Sleek Modular Storage Vault + Optical Uplink Mast
    topHeight = 2.8;
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.92, 1.45, 16), titaniumMat);
    vault.position.y = 0.92;
    vault.castShadow = true;
    group.add(vault);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.82, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      glassShellMat
    );
    dome.position.y = 1.64;
    group.add(dome);

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.04, 10, 36), makeNeonMat(2.0));
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.64;
    group.add(band);
    accentMeshes.push(band);
  } else if (node.type === 'sqs') {
    // Amazon SQS: Horizontal High-Speed Queue Buffer Array
    topHeight = 2.0;
    for (let i = -1; i <= 1; i++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.75, 1.45), titaniumMat);
      slot.position.set(i * 0.55, 0.6, 0);
      slot.castShadow = true;
      group.add(slot);

      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 1.3), makeNeonMat(2.1));
      bar.position.set(i * 0.55, 1.02, 0);
      group.add(bar);
      accentMeshes.push(bar);
    }
  } else if (node.type === 'users') {
    // Amazon Route 53 Ingress: Precision Gyroscopic Holographic Gateway
    topHeight = 2.6;
    const outer = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.055, 14, 48), makeNeonMat(2.2));
    outer.position.y = 1.35;
    group.add(outer);
    accentMeshes.push(outer);
    spinParts.push(outer);

    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.04, 12, 40), makeNeonMat(1.8));
    inner.position.y = 1.35;
    inner.rotation.y = Math.PI / 2;
    group.add(inner);
    accentMeshes.push(inner);
    spinParts.push(inner);
  } else if (node.type === 'cdn') {
    // Amazon CloudFront: Tapered Glass Edge Spire + Rotating Satellite Telemetry Ring
    topHeight = 3.9;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.78, 2.9, 8), curtainWallMat);
    spire.position.y = 1.65;
    spire.castShadow = true;
    group.add(spire);

    const satRing = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.038, 10, 48), makeNeonMat(2.1));
    satRing.rotation.x = Math.PI / 2.3;
    satRing.position.y = 2.85;
    group.add(satRing);
    accentMeshes.push(satRing);
    spinParts.push(satRing);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), makeNeonMat(2.6));
    beacon.position.y = 3.32;
    group.add(beacon);
    accentMeshes.push(beacon);
  } else {
    // Amazon API Gateway: Sleek Illuminated Multi-Tier Glass Terminal
    topHeight = 3.2;
    const hub = new THREE.Mesh(new THREE.BoxGeometry(1.52, 2.55, 1.52), curtainWallMat);
    hub.position.y = 1.48;
    hub.castShadow = true;
    group.add(hub);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.2, 1.66), darkSteelMat);
    roof.position.y = 2.82;
    group.add(roof);

    for (let i = 0; i < 3; i++) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.045, 1.58), makeNeonMat(1.9));
      strip.position.y = 0.8 + i * 0.78;
      group.add(strip);
      accentMeshes.push(strip);
    }
  }

  // Dynamic alarm point light (casts dramatic red light onto neighboring buildings during 429s!)
  const alarmLight = new THREE.PointLight(0xff2a3c, 0, 9);
  alarmLight.position.y = topHeight + 0.9;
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

  const cameraApiRef = useRef<{
    setView: (mode: 'iso' | 'cinematic' | 'top') => void;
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

  // 1. Initialize God-Tier Three.js Renderer + PMREM Reflections + UnrealBloomPass
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x030711);
    scene.fog = new THREE.FogExp2(0x030711, 0.013);

    const width = container.clientWidth;
    const height = container.clientHeight;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 220);
    camera.position.set(18.5, 14.5, 20.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    // Real studio environment reflections for brushed steel & glass curtain walls
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.45;

    // HDR Selective UnrealBloom Post-Processing Pipeline
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.52, // strength: crisp cinematic neon bloom without washout
      0.42, // radius
      0.85  // threshold: only HDR emissives & fire bloom!
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minDistance = 8;
    controls.maxDistance = 52;
    controls.target.set(0.5, 1.0, 0);
    controls.autoRotateSpeed = 0.65;

    cameraApiRef.current = {
      setView: (mode) => {
        if (mode === 'iso') {
          camera.position.set(18.5, 14.5, 20.5);
          controls.target.set(0.5, 1.0, 0);
        } else if (mode === 'cinematic') {
          camera.position.set(15, 5.8, 17);
          controls.target.set(1.2, 2.0, 0);
        } else {
          camera.position.set(0, 31, 6);
          controls.target.set(0, 0, 0);
        }
        controls.update();
      },
    };

    // Architectural 3-point lighting
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0a0f1e, 0.7);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.6);
    keyLight.position.set(22, 32, 18);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 85;
    keyLight.shadow.camera.left = -25;
    keyLight.shadow.camera.right = 25;
    keyLight.shadow.camera.top = 25;
    keyLight.shadow.camera.bottom = -25;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6366f1, 0.85);
    rimLight.position.set(-22, 14, -18);
    scene.add(rimLight);

    // High-Craft Brushed-Slate Architectural Datacenter Island
    const boardW = GRID_COLS * CELL + 1.8;
    const boardD = GRID_ROWS * CELL + 1.8;
    const floorTex = createCityFloorTexture();
    const islandTopMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      metalness: 0.72,
      roughness: 0.28,
    });
    const islandSideMat = new THREE.MeshStandardMaterial({
      color: 0x090f1d,
      metalness: 0.85,
      roughness: 0.35,
    });

    const island = new THREE.Mesh(new THREE.BoxGeometry(boardW, 0.9, boardD), [
      islandSideMat,
      islandSideMat,
      islandTopMat,
      islandSideMat,
      islandSideMat,
      islandSideMat,
    ]);
    island.position.y = -0.45;
    island.receiveShadow = true;
    scene.add(island);

    // Glowing HDR cyan architectural bevel frame
    const rimLine = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(boardW + 0.04, 0.92, boardD + 0.04)),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
    );
    rimLine.position.y = -0.45;
    scene.add(rimLine);

    // Subtle deep-space ambient dust / stars
    const starCount = 500;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 130;
      starPos[i * 3 + 1] = Math.random() * 50 - 8;
      starPos[i * 3 + 2] = (Math.random() - 0.5) * 130;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    scene.add(
      new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: 0x94a3b8, size: 0.14, transparent: true, opacity: 0.45 })
      )
    );

    // Invisible raycast plane for placing buildings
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

    // Raycasting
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
      composer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Sleek elongated fiber-optic energy streak geometry (NOT chunky balls!)
    const streakGeo = new THREE.CapsuleGeometry(0.055, 0.42, 6, 10);
    streakGeo.rotateX(Math.PI / 2); // Align along +Z for lookAt() tangent orientation!
    const smokeGeo = new THREE.DodecahedronGeometry(0.24, 1);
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
            const speedBoost = status === 'critical' ? 2.4 : rt && rt.cacheHitRate > 0.55 ? 2.0 : 1.0;
            for (const sp of handle.spinParts) sp.rotation.y += dt * 0.95 * speedBoost;
            for (const bp of handle.bobParts) {
              bp.obj.position.y = bp.baseY + Math.sin(now * 0.0038 + node.gx) * 0.13;
            }
          }

          const ringMat = handle.selectionRing.material as THREE.MeshBasicMaterial;
          if (isSel) {
            ringMat.color.setHex(0x38bdf8);
            ringMat.opacity = 0.85;
          } else if (status === 'critical') {
            ringMat.color.setHex(0xff2a3c);
            ringMat.opacity = 0.45 + pulse * 0.45;
          } else if (node.type === 'bedrock_fallback' && rt && rt.rps > 0.3) {
            ringMat.color.setHex(0x10b981);
            ringMat.opacity = 0.5 + pulse * 0.35;
          } else {
            ringMat.opacity = 0;
          }

          for (const am of handle.accentMeshes) {
            const mat = am.material as THREE.MeshStandardMaterial;
            if (status === 'offline') {
              mat.color.setHex(0x1e293b);
              mat.emissive.setHex(0x0f172a);
              mat.emissiveIntensity = 0.1;
            } else if (status === 'critical') {
              mat.color.setHex(0xff3344);
              mat.emissive.setHex(0xff2233);
              mat.emissiveIntensity = 1.6 + pulse * 2.2;
            } else if (status === 'standby') {
              mat.color.copy(handle.baseColor).multiplyScalar(0.35);
              mat.emissive.copy(handle.baseColor);
              mat.emissiveIntensity = 0.25;
            } else {
              mat.color.copy(handle.baseColor);
              mat.emissive.copy(handle.baseColor);
              mat.emissiveIntensity =
                node.type === 'bedrock_fallback' && rt && rt.rps > 0.3 ? 2.5 : 1.45 + pulse * 0.4;
            }
          }

          if (handle.alarmLight) {
            handle.alarmLight.intensity = status === 'critical' ? 3.5 + pulse * 5.0 : 0;
          }

          // Dramatic HDR fire embers & volumetric dark smoke on critical/429 nodes
          if (st.isPlaying && rt && status === 'critical' && Math.random() < 0.42) {
            const isFire = Math.random() < 0.55;
            const pMat = new THREE.MeshBasicMaterial({
              color: isFire ? (Math.random() < 0.5 ? 0xff3b2f : 0xff9500) : 0x334155,
              transparent: true,
              opacity: isFire ? 1.0 : 0.45,
              toneMapped: !isFire,
            });
            const pm = new THREE.Mesh(isFire ? emberGeo : smokeGeo, pMat);
            const wp = handle.group.position;
            pm.position.set(
              wp.x + (Math.random() - 0.5) * 1.0,
              handle.height + 0.1,
              wp.z + (Math.random() - 0.5) * 1.0
            );
            objs.particlesGroup.add(pm);
            objs.particles.push({
              mesh: pm,
              vx: (Math.random() - 0.5) * 0.6,
              vy: isFire ? 2.1 + Math.random() * 1.6 : 1.2 + Math.random() * 0.8,
              vz: (Math.random() - 0.5) * 0.6,
              life: 0,
              maxLife: isFire ? 0.72 : 1.5,
              kind: isFire ? 'fire' : 'smoke',
            });
          } else if (
            st.isPlaying &&
            rt &&
            node.type === 'cache' &&
            rt.cacheHitRate >= 0.6 &&
            Math.random() < 0.16
          ) {
            const pm = new THREE.Mesh(
              emberGeo,
              new THREE.MeshBasicMaterial({
                color: 0x22d3ee,
                transparent: true,
                opacity: 0.95,
                toneMapped: false,
              })
            );
            const wp = handle.group.position;
            pm.position.set(
              wp.x + (Math.random() - 0.5) * 0.8,
              handle.height - 0.2,
              wp.z + (Math.random() - 0.5) * 0.8
            );
            objs.particlesGroup.add(pm);
            objs.particles.push({
              mesh: pm,
              vx: (Math.random() - 0.5) * 0.35,
              vy: 2.0,
              vz: (Math.random() - 0.5) * 0.35,
              life: 0,
              maxLife: 0.7,
              kind: 'spark',
            });
          }
        }

        // Update sleek fiber conduit glow
        for (const [, ec] of objs.edgeCurves) {
          const dstRt = st.metrics.nodeStates[ec.edge.to];
          const srcRt = st.metrics.nodeStates[ec.edge.from];
          const mat = ec.tube.material as THREE.MeshStandardMaterial;
          if (ec.edge.kind === 'fallback') {
            const active = Boolean(dstRt && dstRt.rps > 0.3);
            mat.color.setHex(active ? 0x10b981 : 0x1e293b);
            mat.emissive.setHex(active ? 0x10b981 : 0x0f172a);
            mat.emissiveIntensity = active ? 1.8 : 0.15;
            mat.opacity = active ? 0.85 : 0.25;
          } else if (srcRt?.status === 'critical' || dstRt?.status === 'critical') {
            mat.color.setHex(0xff3344);
            mat.emissive.setHex(0xff2233);
            mat.emissiveIntensity = 1.5;
          } else if (ec.edge.kind === 'rag') {
            mat.color.setHex(0x14b8a6);
            mat.emissive.setHex(0x14b8a6);
            mat.emissiveIntensity = 0.8;
          } else {
            mat.color.setHex(0x38bdf8);
            mat.emissive.setHex(0x38bdf8);
            mat.emissiveIntensity = 0.7;
          }
        }

        // Spawn sleek directional light-streak packets
        if (st.isPlaying) {
          spawnAcc += dt * Math.min(36, 9 + st.metrics.totalRps * 0.35);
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

              const dstNode = st.nodes.find((n) => n.id === ec.edge.to);
              let pColor = 0x38bdf8;
              if (ec.edge.kind === 'fallback') pColor = 0x34d399;
              else if (dstRt && (dstRt.throttledRate > 0.1 || dstRt.errorRate > 0.2)) pColor = 0xff3b30;
              else if (dstNode?.type === 'bedrock') pColor = 0xfbbf24;
              else if (dstNode?.type === 'opensearch') pColor = 0x2dd4bf;

              const pMesh = new THREE.Mesh(
                streakGeo,
                new THREE.MeshBasicMaterial({ color: pColor, toneMapped: false })
              );
              objs.packetsGroup.add(pMesh);
              objs.packets.push({
                mesh: pMesh,
                curve: ec.curve,
                progress: 0,
                speed: 0.5 + Math.random() * 0.45,
              });
            }
          }
          while (objs.packets.length > 180) {
            const old = objs.packets.shift();
            if (old) {
              objs.packetsGroup.remove(old.mesh);
              (old.mesh.material as THREE.Material).dispose();
            }
          }
        }

        // Advance & orient sleek fiber streaks tangent to curve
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

        // Advance fire & smoke particles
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
            mat.opacity = (1 - frac) * (pt.kind === 'smoke' ? 0.42 : 1.0);
            const scale = pt.kind === 'smoke' ? 1 + frac * 2.4 : 1 - frac * 0.4;
            pt.mesh.scale.setScalar(scale);
          }
        }

        // Project 3D building labels (~20Hz)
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
              handle.height + (node.type === 'bedrock' || node.type === 'bedrock_fallback' ? 1.15 : 0.65),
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
            } else if (node.type === 'bedrock_fallback' && rt && rt.rps > 0.3) {
              alertText = 'FAILOVER ACTIVE';
              alertClass = 'bg-emerald-500 text-slate-950';
            } else if (node.type === 'cache' && rt && rt.cacheHitRate >= 0.6) {
              alertText = `${Math.round(rt.cacheHitRate * 100)}% CACHE HIT`;
              alertClass = 'bg-cyan-400 text-slate-950';
            }

            nextLabels.push({
              id: node.id,
              label: node.label,
              sublabel: node.sublabel || AWS_SERVICE_CATALOG[node.type].awsService,
              cost: rt && rt.monthlyCost > 0 ? formatMoney(rt.monthlyCost) : '',
              alertText,
              alertClass,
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

      composer.render();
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
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [onConnectNodes, onPlaceNode, onSelectNode]);

  // 2. Sync Nodes & Edges into 3D Scene
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;

    while (objs.buildingsGroup.children.length > 0) {
      objs.buildingsGroup.remove(objs.buildingsGroup.children[0]);
    }
    objs.buildingHandles.clear();

    for (const node of nodes) {
      const handle = buildGodTierBuilding(node);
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
      const arcHeight = edge.kind === 'fallback' ? 1.55 : edge.kind === 'rag' ? 0.95 : 0.42;
      p1.y = 0.24;
      p2.y = 0.24;
      mid.y = arcHeight;

      const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
      const tubeGeo = new THREE.TubeGeometry(curve, 28, edge.kind === 'fallback' ? 0.035 : 0.042, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({
        color: edge.kind === 'fallback' ? 0x10b981 : 0x38bdf8,
        emissive: edge.kind === 'fallback' ? 0x10b981 : 0x38bdf8,
        emissiveIntensity: 0.7,
        transparent: true,
        opacity: 0.55,
        roughness: 0.15,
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

      {/* Crisp 3D-Projected Floating Labels */}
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
                className={`rounded-lg border px-2 py-0.5 text-center shadow-xl backdrop-blur-md ${
                  lb.selected
                    ? 'border-sky-400 bg-sky-950/90 text-sky-200'
                    : lb.status === 'critical'
                      ? 'border-rose-500/70 bg-slate-950/90 text-rose-200'
                      : 'border-slate-700/60 bg-slate-950/75 text-slate-100'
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

      {/* Camera & 360° Cinematic Orbit Controls */}
      <div className="pointer-events-auto fixed bottom-4 left-4 z-20 flex flex-col gap-1.5 rounded-2xl border border-slate-700/70 bg-slate-950/85 p-2 shadow-2xl backdrop-blur-xl">
        <button
          onClick={() => setAutoOrbit((v) => !v)}
          className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            autoOrbit
              ? 'border-sky-400 bg-sky-500/25 text-sky-200 shadow-lg shadow-sky-500/20'
              : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-sky-400/60'
          }`}
        >
          <Rotate3d className={`h-3.5 w-3.5 text-sky-400 ${autoOrbit ? 'animate-spin' : ''}`} />
          360° Orbit
        </button>
        <div className="flex gap-1">
          <button
            onClick={() => cameraApiRef.current?.setView('iso')}
            className="flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-slate-600 hover:text-white"
          >
            Iso
          </button>
          <button
            onClick={() => cameraApiRef.current?.setView('cinematic')}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-slate-600 hover:text-white"
          >
            <Camera className="h-3 w-3" />
            Low
          </button>
          <button
            onClick={() => cameraApiRef.current?.setView('top')}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-slate-600 hover:text-white"
          >
            <Compass className="h-3 w-3" />
            Top
          </button>
        </div>
      </div>
    </div>
  );
};
