import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Camera, Compass, Moon, Rotate3d, Sun, Sunset } from 'lucide-react';
import type {
  CityEdge,
  CityNode,
  NodeRuntimeState,
  NodeType,
  SimMetrics,
} from '../types/city';
import { AWS_SERVICE_CATALOG, BEDROCK_MODELS } from '../engine/models';
import {
  createBuildingFacadeTexture,
  createCityDioramaGroundTexture,
} from '../engine/textures';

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

type LightingTheme = 'dusk' | 'daylight' | 'night';

interface LabelProjection {
  id: string;
  label: string;
  cost: string;
  color: string;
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

const facadeCache = new Map<string, { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture }>();
function getFacade(hex: string) {
  let entry = facadeCache.get(hex);
  if (!entry) {
    entry = createBuildingFacadeTexture(hex);
    facadeCache.set(hex, entry);
  }
  return entry;
}

/** Adds realistic rooftop HVAC units, parapet, and comms mast to skyscrapers */
function addRooftopDetails(
  group: THREE.Group,
  topY: number,
  width: number,
  metalMat: THREE.Material,
  darkMat: THREE.Material,
  beaconMat: THREE.Material,
  accentMeshes: THREE.Mesh[]
) {
  // Recessed penthouse mechanical housing
  const hvac = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.45, 0.24, width * 0.35),
    metalMat
  );
  hvac.position.set(-width * 0.14, topY + 0.12, -width * 0.1);
  hvac.castShadow = true;
  group.add(hvac);

  // Cooling unit cylinder
  const chiller = new THREE.Mesh(
    new THREE.CylinderGeometry(width * 0.12, width * 0.12, 0.18, 12),
    darkMat
  );
  chiller.position.set(width * 0.2, topY + 0.09, width * 0.14);
  group.add(chiller);

  // Slender comms spire + aviation tip beacon
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.032, 0.65, 8), metalMat);
  mast.position.set(width * 0.24, topY + 0.32, -width * 0.2);
  group.add(mast);

  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), beaconMat);
  tip.position.set(width * 0.24, topY + 0.66, -width * 0.2);
  group.add(tip);
  accentMeshes.push(tip);
}

/** Builds a stylized architectural courtyard tree for realistic diorama scale */
function buildArchitecturalTree(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.065, 0.35, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.9 })
  );
  trunk.position.y = 0.18;
  g.add(trunk);

  const foliage = new THREE.Mesh(
    new THREE.ConeGeometry(0.28, 0.72, 7),
    new THREE.MeshStandardMaterial({ color: 0x164e3f, roughness: 0.75, metalness: 0.05 })
  );
  foliage.position.y = 0.62;
  foliage.castShadow = true;
  g.add(foliage);

  const planter = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.1, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x263248, roughness: 0.7 })
  );
  planter.position.y = 0.05;
  g.add(planter);

  g.position.set(x, 0, z);
  return g;
}

function buildArchitecturalBuilding(node: CityNode): BuildingHandle {
  const group = new THREE.Group();
  group.userData.nodeId = node.id;

  const spec = AWS_SERVICE_CATALOG[node.type];
  let hexColor = spec.color;
  if ((node.type === 'bedrock' || node.type === 'bedrock_fallback') && node.config.model) {
    hexColor = BEDROCK_MODELS[node.config.model].accentColor;
  }

  const baseColor = new THREE.Color(hexColor);
  const facade = getFacade(hexColor);

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x243044,
    metalness: 0.25,
    roughness: 0.68,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.78,
    roughness: 0.28,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x151e30,
    metalness: 0.85,
    roughness: 0.32,
  });

  const curtainWallMat = new THREE.MeshStandardMaterial({
    map: facade.map,
    emissiveMap: facade.emissiveMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.65,
    metalness: 0.65,
    roughness: 0.22,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: baseColor.clone().lerp(new THREE.Color(0x94a3b8), 0.45),
    emissive: baseColor,
    emissiveIntensity: 0.12,
    transparent: true,
    opacity: 0.48,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  // Tasteful accent strip (glows cleanly WITHOUT turning into a blown-out white blob!)
  const makeAccentMat = (intensity = 1.15) =>
    new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: intensity,
      metalness: 0.25,
      roughness: 0.2,
    });

  const accentMeshes: THREE.Mesh[] = [];
  const spinParts: THREE.Object3D[] = [];
  const bobParts: { obj: THREE.Object3D; baseY: number }[] = [];

  // Realistic stepped architectural concrete plinth (NO blinding white bloom!)
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(CELL * 0.84, 0.16, CELL * 0.84),
    concreteMat
  );
  plinth.position.y = 0.08;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // Subtle recessed architectural accent inlay along front edge only
  const badgeBar = new THREE.Mesh(
    new THREE.BoxGeometry(CELL * 0.6, 0.04, 0.05),
    makeAccentMat(1.2)
  );
  badgeBar.position.set(0, 0.17, CELL * 0.41);
  group.add(badgeBar);
  accentMeshes.push(badgeBar);

  // Clean selection / alert perimeter ring
  const selectionRing = new THREE.Mesh(
    new THREE.RingGeometry(CELL * 0.46, CELL * 0.51, 48),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    })
  );
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.02;
  group.add(selectionRing);

  let topHeight = 3.0;

  if (node.type === 'bedrock' || node.type === 'bedrock_fallback') {
    // Monumental Stepped Flagship Glass Skyscraper
    topHeight = node.type === 'bedrock' ? 5.6 : 4.6;

    const podium = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 1.9), titaniumMat);
    podium.position.y = 0.48;
    podium.castShadow = true;
    podium.receiveShadow = true;
    group.add(podium);

    // Lower broad glass shaft
    const lowerH = (topHeight - 1.3) * 0.62;
    const lowerShaft = new THREE.Mesh(new THREE.BoxGeometry(1.48, lowerH, 1.48), curtainWallMat);
    lowerShaft.position.y = 0.8 + lowerH / 2;
    lowerShaft.castShadow = true;
    group.add(lowerShaft);

    // Upper setback terraced tower
    const upperH = (topHeight - 1.3) * 0.42;
    const upperShaft = new THREE.Mesh(new THREE.BoxGeometry(1.12, upperH, 1.12), curtainWallMat);
    upperShaft.position.y = 0.8 + lowerH + upperH / 2;
    upperShaft.castShadow = true;
    group.add(upperShaft);

    // Vertical structural bronze/steel corner fins
    for (const [ox, oz] of [
      [-0.76, -0.76],
      [0.76, -0.76],
      [-0.76, 0.76],
      [0.76, 0.76],
    ]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.11, lowerH + 0.1, 0.11), darkSteelMat);
      fin.position.set(ox, 0.8 + lowerH / 2, oz);
      group.add(fin);
    }

    // Crisp illuminated crown collar
    const collar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 1.18), makeAccentMat(1.4));
    collar.position.y = topHeight - 0.46;
    group.add(collar);
    accentMeshes.push(collar);

    // Precision floating crystal spire + orbital ring
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), makeAccentMat(1.6));
    crystal.position.y = topHeight + 0.32;
    group.add(crystal);
    accentMeshes.push(crystal);
    spinParts.push(crystal);
    bobParts.push({ obj: crystal, baseY: topHeight + 0.32 });

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.025, 10, 48), makeAccentMat(1.3));
    ring.rotation.x = Math.PI / 2.2;
    ring.position.y = topHeight + 0.32;
    group.add(ring);
    accentMeshes.push(ring);
    spinParts.push(ring);
  } else if (node.type === 'ec2') {
    // EC2 Auto Scaling Group: Multi-Tower Compute Campus linked by Skybridge
    topHeight = 3.6;
    const towers = [
      [-0.5, -0.25, 3.1, 0.72],
      [0.48, -0.15, 2.55, 0.68],
      [0.05, 0.48, 2.1, 0.66],
    ];
    for (const [ox, oz, h, w] of towers) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), curtainWallMat);
      t.position.set(ox, 0.16 + h / 2, oz);
      t.castShadow = true;
      group.add(t);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.08, w + 0.04), darkSteelMat);
      cap.position.set(ox, 0.16 + h, oz);
      group.add(cap);
    }
    // Glass skybridge connecting primary towers
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.28), glassMat);
    bridge.position.set(0, 1.85, -0.2);
    group.add(bridge);

    addRooftopDetails(group, 3.28, 0.72, titaniumMat, darkSteelMat, makeAccentMat(1.5), accentMeshes);
  } else if (node.type === 'alb') {
    // Application Load Balancer: Wide Architectural Transit Terminal with Split Arches
    topHeight = 2.6;
    const hall = new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.35, 1.45), curtainWallMat);
    hall.position.y = 0.84;
    hall.castShadow = true;
    group.add(hall);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.18, 1.65), titaniumMat);
    canopy.position.y = 1.6;
    canopy.castShadow = true;
    group.add(canopy);

    // Glowing architectural arch rib across roof
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.055, 10, 32, Math.PI),
      makeAccentMat(1.35)
    );
    arch.position.set(0, 1.68, 0);
    group.add(arch);
    accentMeshes.push(arch);
  } else if (node.type === 'ecs') {
    // Amazon ECS Fargate: Exposed Dark-Steel Exoskeleton with 3 Stacked Container Modules
    topHeight = 3.9;
    for (const [ox, oz] of [
      [-0.78, -0.78],
      [0.78, -0.78],
      [-0.78, 0.78],
      [0.78, 0.78],
    ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.35, 0.11), darkSteelMat);
      col.position.set(ox, 1.84, oz);
      col.castShadow = true;
      group.add(col);
    }
    for (let i = 0; i < 3; i++) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.74, 1.38), curtainWallMat);
      pod.position.y = 0.72 + i * 0.96;
      pod.castShadow = true;
      group.add(pod);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.04, 1.42), makeAccentMat(1.15));
      trim.position.y = 1.1 + i * 0.96;
      group.add(trim);
      accentMeshes.push(trim);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 1.72), titaniumMat);
    roof.position.y = 3.55;
    group.add(roof);
    addRooftopDetails(group, 3.62, 1.4, titaniumMat, darkSteelMat, makeAccentMat(1.4), accentMeshes);
  } else if (node.type === 'compute') {
    // AWS Lambda: Brushed-Steel Finned Compute Blade Tower
    topHeight = 3.5;
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.26, 2.85, 1.26), curtainWallMat);
    core.position.y = 1.6;
    core.castShadow = true;
    group.add(core);

    for (let i = -2; i <= 2; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.75, 1.48), titaniumMat);
      fin.position.set(i * 0.27, 1.6, 0);
      group.add(fin);
    }
    addRooftopDetails(group, 3.02, 1.2, titaniumMat, darkSteelMat, makeAccentMat(1.5), accentMeshes);
  } else if (node.type === 'cache') {
    // ElastiCache Redis: Architectural Glass Cryo-Pavilion
    topHeight = 2.8;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.36, 1.62), titaniumMat);
    base.position.y = 0.34;
    group.add(base);

    const glassBox = new THREE.Mesh(new THREE.BoxGeometry(1.34, 1.65, 1.34), glassMat);
    glassBox.position.y = 1.38;
    group.add(glassBox);

    // Dark structural corner frames
    for (const [ox, oz] of [
      [-0.67, -0.67],
      [0.67, -0.67],
      [-0.67, 0.67],
      [0.67, 0.67],
    ]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.72, 0.08), darkSteelMat);
      p.position.set(ox, 1.38, oz);
      group.add(p);
    }

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), makeAccentMat(1.4));
    core.position.y = 1.4;
    group.add(core);
    accentMeshes.push(core);
    spinParts.push(core);
    bobParts.push({ obj: core, baseY: 1.4 });

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.16, 1.58), darkSteelMat);
    roof.position.y = 2.28;
    group.add(roof);
  } else if (node.type === 'guardrail' || node.type === 'waf') {
    // AWS WAF / Bedrock Guardrails: Twin Armored Pylons + Subtle Laser Defense Curtain
    topHeight = 3.2;
    for (const ox of [-0.66, 0.66]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 2.65, 1.32), titaniumMat);
      pylon.position.set(ox, 1.48, 0);
      pylon.castShadow = true;
      group.add(pylon);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.3, 1.42), darkSteelMat);
    lintel.position.y = 2.9;
    group.add(lintel);

    const field = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 2.25), glassMat);
    field.position.y = 1.48;
    group.add(field);

    for (let i = 0; i < 4; i++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.035, 0.035), makeAccentMat(1.5));
      beam.position.y = 0.6 + i * 0.55;
      group.add(beam);
      accentMeshes.push(beam);
    }
  } else if (node.type === 'opensearch') {
    // OpenSearch Serverless: Cluster of 3 Metallic-Teal Fluted Hexagonal Vector Silos
    topHeight = 3.2;
    const silos = [
      [-0.48, -0.34, 2.4],
      [0.48, -0.34, 2.9],
      [0, 0.48, 2.1],
    ];
    for (const [ox, oz, h] of silos) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.42, h, 6), curtainWallMat);
      cyl.position.set(ox, 0.16 + h / 2, oz);
      cyl.castShadow = true;
      group.add(cyl);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 6), darkSteelMat);
      cap.position.set(ox, 0.16 + h, oz);
      group.add(cap);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.025, 8, 6), makeAccentMat(1.3));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(ox, 0.24 + h, oz);
      group.add(ring);
      accentMeshes.push(ring);
    }
  } else if (node.type === 'aurora' || node.type === 'dynamodb') {
    // Amazon Aurora / DynamoDB: Armored Cylindrical Multi-Tier Data Vault
    topHeight = 2.8;
    const tiers = node.type === 'aurora' ? 3 : 2;
    for (let i = 0; i < tiers; i++) {
      const y = 0.5 + i * 0.74;
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.86, 0.56, 32), titaniumMat);
      drum.position.y = y;
      drum.castShadow = true;
      group.add(drum);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.028, 10, 48), makeAccentMat(1.25));
      collar.rotation.x = Math.PI / 2;
      collar.position.y = y + 0.29;
      group.add(collar);
      accentMeshes.push(collar);
    }
  } else if (node.type === 's3') {
    // Amazon S3: Architectural Storage Dome + Optical Mast
    topHeight = 2.7;
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.9, 1.35, 20), titaniumMat);
    vault.position.y = 0.84;
    vault.castShadow = true;
    group.add(vault);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      glassMat
    );
    dome.position.y = 1.52;
    group.add(dome);

    const band = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.032, 10, 36), makeAccentMat(1.3));
    band.rotation.x = Math.PI / 2;
    band.position.y = 1.52;
    group.add(band);
    accentMeshes.push(band);
  } else if (node.type === 'sqs') {
    // Amazon SQS: High-Speed Queue Buffer Array
    topHeight = 1.9;
    for (let i = -1; i <= 1; i++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.75, 1.45), titaniumMat);
      slot.position.set(i * 0.55, 0.56, 0);
      slot.castShadow = true;
      group.add(slot);

      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 1.25), makeAccentMat(1.3));
      bar.position.set(i * 0.55, 0.96, 0);
      group.add(bar);
      accentMeshes.push(bar);
    }
  } else if (node.type === 'users') {
    // Route 53 Ingress: Precision Gyroscopic Gateway
    topHeight = 2.5;
    const outer = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.048, 14, 48), makeAccentMat(1.4));
    outer.position.y = 1.28;
    group.add(outer);
    accentMeshes.push(outer);
    spinParts.push(outer);

    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.035, 12, 40), makeAccentMat(1.2));
    inner.position.y = 1.28;
    inner.rotation.y = Math.PI / 2;
    group.add(inner);
    accentMeshes.push(inner);
    spinParts.push(inner);
  } else if (node.type === 'cdn') {
    // Amazon CloudFront: Tapered Glass Edge Spire + Rotating Satellite Ring
    topHeight = 3.8;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.76, 2.85, 8), curtainWallMat);
    spire.position.y = 1.6;
    spire.castShadow = true;
    group.add(spire);

    const satRing = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.032, 10, 48), makeAccentMat(1.3));
    satRing.rotation.x = Math.PI / 2.3;
    satRing.position.y = 2.75;
    group.add(satRing);
    accentMeshes.push(satRing);
    spinParts.push(satRing);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 16), makeAccentMat(1.8));
    beacon.position.y = 3.22;
    group.add(beacon);
    accentMeshes.push(beacon);
  } else {
    // Amazon API Gateway: Illuminated Glass Architectural Hub
    topHeight = 3.2;
    const hub = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.5, 1.5), curtainWallMat);
    hub.position.y = 1.42;
    hub.castShadow = true;
    group.add(hub);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.16, 1.62), darkSteelMat);
    roof.position.y = 2.74;
    group.add(roof);
    addRooftopDetails(group, 2.82, 1.4, titaniumMat, darkSteelMat, makeAccentMat(1.4), accentMeshes);
  }

  const alarmLight = new THREE.PointLight(0xff2a3c, 0, 8);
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
  const [theme, setTheme] = useState<LightingTheme>('dusk');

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
    applyTheme: (t: LightingTheme) => void;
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

  // Sync lighting theme changes
  useEffect(() => {
    cameraApiRef.current?.applyTheme(theme);
  }, [theme]);

  // 1. Initialize Architectural Diorama Three.js Engine
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1527);
    scene.fog = new THREE.FogExp2(0x0c1527, 0.01);

    const width = container.clientWidth;
    const height = container.clientHeight;

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 240);
    camera.position.set(19.5, 14.8, 21.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.6;

    // Tasteful Selective HDR Bloom — crisp glow without blowing out buildings into white blobs!
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.24, // refined cinematic strength
      0.34, // tight clean halo
      1.15  // high threshold: ONLY true HDR accents, fiber streaks & fire bloom!
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minDistance = 9;
    controls.maxDistance = 54;
    controls.target.set(0.5, 1.0, 0);
    controls.autoRotateSpeed = 0.6;

    // Architectural 3-point sunlight + twilight sky fill
    const hemi = new THREE.HemisphereLight(0xbfe0ff, 0x1e293b, 1.05);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.85);
    keyLight.position.set(22, 30, 18);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 90;
    keyLight.shadow.camera.left = -26;
    keyLight.shadow.camera.right = 26;
    keyLight.shadow.camera.top = 26;
    keyLight.shadow.camera.bottom = -26;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x60a5fa, 0.75);
    fillLight.position.set(-22, 16, -18);
    scene.add(fillLight);

    cameraApiRef.current = {
      setView: (mode) => {
        if (mode === 'iso') {
          camera.position.set(19.5, 14.8, 21.5);
          controls.target.set(0.5, 1.0, 0);
        } else if (mode === 'cinematic') {
          camera.position.set(16.5, 6.4, 19.5);
          controls.target.set(0.8, 1.8, 0);
        } else {
          camera.position.set(0, 32, 6);
          controls.target.set(0, 0, 0);
        }
        controls.update();
      },
      applyTheme: (t) => {
        if (t === 'daylight') {
          scene.background = new THREE.Color(0xdbe7f5);
          scene.fog = new THREE.FogExp2(0xdbe7f5, 0.008);
          hemi.intensity = 1.4;
          keyLight.color.setHex(0xffffff);
          keyLight.intensity = 2.1;
          bloomPass.strength = 0.12;
          scene.environmentIntensity = 0.85;
        } else if (t === 'night') {
          scene.background = new THREE.Color(0x040711);
          scene.fog = new THREE.FogExp2(0x040711, 0.012);
          hemi.intensity = 0.55;
          keyLight.color.setHex(0xcbd5e1);
          keyLight.intensity = 1.1;
          bloomPass.strength = 0.34;
          scene.environmentIntensity = 0.4;
        } else {
          // Dusk architectural studio (default)
          scene.background = new THREE.Color(0x0e1729);
          scene.fog = new THREE.FogExp2(0x0e1729, 0.01);
          hemi.intensity = 1.05;
          keyLight.color.setHex(0xfff4e6);
          keyLight.intensity = 1.85;
          bloomPass.strength = 0.24;
          scene.environmentIntensity = 0.6;
        }
      },
    };

    // Sculpted Architectural Diorama Baseplate with Streets & VPC Subnet Districts
    const boardW = GRID_COLS * CELL + 2.2;
    const boardD = GRID_ROWS * CELL + 2.2;
    const groundTex = createCityDioramaGroundTexture();
    const topMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      metalness: 0.22,
      roughness: 0.72,
    });
    const bevelSideMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.65,
      roughness: 0.35,
    });
    const underSlabMat = new THREE.MeshStandardMaterial({
      color: 0x0b1220,
      metalness: 0.7,
      roughness: 0.4,
    });

    const island = new THREE.Mesh(new THREE.BoxGeometry(boardW, 0.75, boardD), [
      bevelSideMat,
      bevelSideMat,
      topMat,
      underSlabMat,
      bevelSideMat,
      bevelSideMat,
    ]);
    island.position.y = -0.375;
    island.receiveShadow = true;
    scene.add(island);

    // Sleek recessed lower pedestal shadow skirt
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(boardW - 0.8, 0.45, boardD - 0.8),
      underSlabMat
    );
    skirt.position.y = -0.95;
    scene.add(skirt);

    // Subtle perimeter architectural landscaping (trees & courtyard planters around edges)
    const landscapingGroup = new THREE.Group();
    const treeSpots: [number, number][] = [
      [-boardW / 2 + 1.1, -boardD / 2 + 1.1],
      [-boardW / 2 + 2.2, -boardD / 2 + 1.1],
      [boardW / 2 - 1.1, -boardD / 2 + 1.1],
      [boardW / 2 - 2.2, -boardD / 2 + 1.1],
      [-boardW / 2 + 1.1, boardD / 2 - 1.4],
      [boardW / 2 - 1.1, boardD / 2 - 1.4],
      [-boardW / 2 + 1.1, 0],
      [boardW / 2 - 1.1, 0],
    ];
    for (const [tx, tz] of treeSpots) {
      landscapingGroup.add(buildArchitecturalTree(tx, tz));
    }
    scene.add(landscapingGroup);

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

    // Sleek directional fiber-optic light streak
    const streakGeo = new THREE.CapsuleGeometry(0.048, 0.38, 6, 10);
    streakGeo.rotateX(Math.PI / 2);
    const smokeGeo = new THREE.DodecahedronGeometry(0.24, 1);
    const emberGeo = new THREE.OctahedronGeometry(0.085, 0);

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
            const speedBoost = status === 'critical' ? 2.2 : rt && rt.cacheHitRate > 0.55 ? 1.8 : 1.0;
            for (const sp of handle.spinParts) sp.rotation.y += dt * 0.85 * speedBoost;
            for (const bp of handle.bobParts) {
              bp.obj.position.y = bp.baseY + Math.sin(now * 0.0035 + node.gx) * 0.1;
            }
          }

          const ringMat = handle.selectionRing.material as THREE.MeshBasicMaterial;
          if (isSel) {
            ringMat.color.setHex(0x38bdf8);
            ringMat.opacity = 0.8;
          } else if (status === 'critical') {
            ringMat.color.setHex(0xef4444);
            ringMat.opacity = 0.4 + pulse * 0.45;
          } else if (node.type === 'bedrock_fallback' && rt && rt.rps > 0.3) {
            ringMat.color.setHex(0x10b981);
            ringMat.opacity = 0.45 + pulse * 0.3;
          } else {
            ringMat.opacity = 0;
          }

          for (const am of handle.accentMeshes) {
            const mat = am.material as THREE.MeshStandardMaterial;
            if (status === 'offline') {
              mat.color.setHex(0x334155);
              mat.emissive.setHex(0x0f172a);
              mat.emissiveIntensity = 0.1;
            } else if (status === 'critical') {
              mat.color.setHex(0xff3344);
              mat.emissive.setHex(0xff2233);
              mat.emissiveIntensity = 1.5 + pulse * 1.4;
            } else if (status === 'standby') {
              mat.color.copy(handle.baseColor).multiplyScalar(0.4);
              mat.emissive.copy(handle.baseColor);
              mat.emissiveIntensity = 0.25;
            } else {
              mat.color.copy(handle.baseColor);
              mat.emissive.copy(handle.baseColor);
              mat.emissiveIntensity =
                node.type === 'bedrock_fallback' && rt && rt.rps > 0.3 ? 1.8 : 1.15 + pulse * 0.25;
            }
          }

          if (handle.alarmLight) {
            handle.alarmLight.intensity = status === 'critical' ? 2.5 + pulse * 3.5 : 0;
          }

          if (st.isPlaying && rt && status === 'critical' && Math.random() < 0.38) {
            const isFire = Math.random() < 0.52;
            const pMat = new THREE.MeshBasicMaterial({
              color: isFire ? (Math.random() < 0.5 ? 0xff3b2f : 0xff9500) : 0x334155,
              transparent: true,
              opacity: isFire ? 0.95 : 0.42,
              toneMapped: !isFire,
            });
            const pm = new THREE.Mesh(isFire ? emberGeo : smokeGeo, pMat);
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
              vy: isFire ? 1.9 + Math.random() * 1.3 : 1.1 + Math.random() * 0.8,
              vz: (Math.random() - 0.5) * 0.5,
              life: 0,
              maxLife: isFire ? 0.72 : 1.45,
              kind: isFire ? 'fire' : 'smoke',
            });
          }
        }

        // Update conduit colors
        for (const [, ec] of objs.edgeCurves) {
          const dstRt = st.metrics.nodeStates[ec.edge.to];
          const srcRt = st.metrics.nodeStates[ec.edge.from];
          const mat = ec.tube.material as THREE.MeshStandardMaterial;
          if (ec.edge.kind === 'fallback') {
            const active = Boolean(dstRt && dstRt.rps > 0.3);
            mat.color.setHex(active ? 0x10b981 : 0x334155);
            mat.emissive.setHex(active ? 0x10b981 : 0x0f172a);
            mat.emissiveIntensity = active ? 1.2 : 0.1;
            mat.opacity = active ? 0.85 : 0.25;
          } else if (srcRt?.status === 'critical' || dstRt?.status === 'critical') {
            mat.color.setHex(0xef4444);
            mat.emissive.setHex(0xef4444);
            mat.emissiveIntensity = 1.2;
          } else if (ec.edge.kind === 'rag') {
            mat.color.setHex(0x14b8a6);
            mat.emissive.setHex(0x14b8a6);
            mat.emissiveIntensity = 0.65;
          } else {
            mat.color.setHex(0x38bdf8);
            mat.emissive.setHex(0x38bdf8);
            mat.emissiveIntensity = 0.55;
          }
        }

        // Spawn sleek fiber-optic light streaks
        if (st.isPlaying) {
          spawnAcc += dt * Math.min(34, 8 + st.metrics.totalRps * 0.3);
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
              if (Math.random() > 0.42) continue;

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
                speed: 0.48 + Math.random() * 0.42,
              });
            }
          }
          while (objs.packets.length > 160) {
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
            const mat = pt.mesh.material as THREE.MeshBasicMaterial;
            mat.opacity = (1 - frac) * (pt.kind === 'smoke' ? 0.4 : 0.95);
            const scale = pt.kind === 'smoke' ? 1 + frac * 2.2 : 1 - frac * 0.4;
            pt.mesh.scale.setScalar(scale);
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
              handle.height + (node.type === 'bedrock' || node.type === 'bedrock_fallback' ? 1.05 : 0.6),
              handle.group.position.z
            );
            tmpVec.project(camera);

            const sx = (tmpVec.x * 0.5 + 0.5) * w;
            const sy = (-tmpVec.y * 0.5 + 0.5) * h;
            const visible = tmpVec.z < 1 && sx > -80 && sx < w + 80 && sy > 45 && sy < h - 45;

            let alertText: string | null = null;
            let alertClass = 'bg-rose-500 text-white';
            if (status === 'offline') alertText = 'OFFLINE';
            else if (rt && rt.throttledRate > 0.08)
              alertText = `429 THROTTLED ${Math.round(rt.throttledRate * 100)}%`;
            else if (rt && status === 'critical')
              alertText = `OVERLOADED ${Math.round(rt.utilization * 100)}%`;
            else if (node.type === 'bedrock_fallback' && rt && rt.rps > 0.3) {
              alertText = 'FAILOVER ACTIVE';
              alertClass = 'bg-emerald-500 text-slate-950';
            }

            nextLabels.push({
              id: node.id,
              label: node.label,
              cost: rt && rt.monthlyCost > 0 ? formatMoney(rt.monthlyCost) : '',
              color: AWS_SERVICE_CATALOG[node.type].color,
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

  // 2. Sync Nodes & Edges
  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;

    while (objs.buildingsGroup.children.length > 0) {
      objs.buildingsGroup.remove(objs.buildingsGroup.children[0]);
    }
    objs.buildingHandles.clear();

    for (const node of nodes) {
      const handle = buildArchitecturalBuilding(node);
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
      const arcHeight = edge.kind === 'fallback' ? 1.5 : edge.kind === 'rag' ? 0.85 : 0.36;
      p1.y = 0.22;
      p2.y = 0.22;
      mid.y = arcHeight;

      const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
      const tubeGeo = new THREE.TubeGeometry(
        curve,
        28,
        edge.kind === 'fallback' ? 0.032 : 0.038,
        8,
        false
      );
      const tubeMat = new THREE.MeshStandardMaterial({
        color: edge.kind === 'fallback' ? 0x10b981 : 0x38bdf8,
        emissive: edge.kind === 'fallback' ? 0x10b981 : 0x38bdf8,
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.55,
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

      {/* Crisp Architectural Floating Labels */}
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
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-0.5 shadow-xl backdrop-blur-md ${
                  lb.selected
                    ? 'border-sky-400 bg-sky-950/90 text-sky-100'
                    : lb.status === 'critical'
                      ? 'border-rose-500/70 bg-slate-950/90 text-rose-200'
                      : 'border-slate-700/60 bg-slate-950/80 text-slate-100'
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: lb.color }}
                />
                <div className="leading-tight">
                  <div className="whitespace-nowrap text-[11px] font-semibold">{lb.label}</div>
                  {lb.cost && (
                    <div className="font-mono text-[10px] font-bold text-amber-300">{lb.cost}</div>
                  )}
                </div>
              </div>
            </div>
          ) : null
        )}
      </div>

      {/* Camera & Lighting Theme Dock (Bottom-Left) */}
      <div className="pointer-events-auto fixed bottom-4 left-4 z-20 flex flex-col gap-1.5 rounded-2xl border border-slate-700/70 bg-slate-950/85 p-2 shadow-2xl backdrop-blur-xl">
        <div className="flex gap-1">
          <button
            onClick={() => setAutoOrbit((v) => !v)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
              autoOrbit
                ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-sky-400/60'
            }`}
          >
            <Rotate3d className={`h-3.5 w-3.5 text-sky-400 ${autoOrbit ? 'animate-spin' : ''}`} />
            360°
          </button>
          <button
            onClick={() => setTheme('dusk')}
            className={`rounded-xl border p-1.5 transition ${
              theme === 'dusk'
                ? 'border-amber-400/70 bg-amber-500/20 text-amber-300'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
            }`}
            title="Dusk Architectural Studio"
          >
            <Sunset className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setTheme('daylight')}
            className={`rounded-xl border p-1.5 transition ${
              theme === 'daylight'
                ? 'border-sky-400/70 bg-sky-500/20 text-sky-300'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
            }`}
            title="Clean Daylight Studio"
          >
            <Sun className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setTheme('night')}
            className={`rounded-xl border p-1.5 transition ${
              theme === 'night'
                ? 'border-indigo-400/70 bg-indigo-500/20 text-indigo-300'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
            }`}
            title="Cyber Night Mode"
          >
            <Moon className="h-3.5 w-3.5" />
          </button>
        </div>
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
