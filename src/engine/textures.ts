import * as THREE from 'three';

/**
 * Generates an ultra-crisp architectural glass curtain-wall + illuminated
 * datacenter/office window texture with anodized aluminum mullions.
 */
export function createBuildingFacadeTexture(accentHex: string): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const ectx = emCanvas.getContext('2d')!;

  // Brushed dark architectural aluminum spandrel base
  ctx.fillStyle = '#151d2e';
  ctx.fillRect(0, 0, size, size);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 14;
  const cellW = size / cols;
  const cellH = size / rows;

  let seed = accentHex.split('').reduce((a, c) => a + c.charCodeAt(0) * 31, 97);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    // Architectural concrete/steel floor slab
    ctx.fillStyle = '#243047';
    ctx.fillRect(0, r * cellH, size, 6);
    ctx.fillStyle = '#0d1320';
    ctx.fillRect(0, r * cellH + 6, size, 2);

    for (let c = 0; c < cols; c++) {
      const x = c * cellW + 5;
      const y = r * cellH + 9;
      const w = cellW - 10;
      const h = cellH - 12;

      // Reflective tinted architectural glass pane
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, '#243854');
      grad.addColorStop(0.5, '#192942');
      grad.addColorStop(1, '#101b2e');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Diagonal glass specular sheen
      ctx.fillStyle = 'rgba(226, 232, 240, 0.08)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.65, y);
      ctx.lineTo(x, y + h * 0.65);
      ctx.closePath();
      ctx.fill();

      const lit = rand();
      if (lit > 0.56) {
        const isWarm = lit > 0.72 && lit < 0.88;
        const isAccent = lit >= 0.88;
        const glow = isAccent ? accentHex : isWarm ? '#fde68a' : '#dbeafe';
        ctx.fillStyle = glow;
        ctx.globalAlpha = isAccent ? 0.5 : 0.32;
        ctx.fillRect(x + 2, y + 3, w - 4, h - 5);
        ctx.globalAlpha = 1;

        ectx.fillStyle = glow;
        ectx.globalAlpha = isAccent ? 0.58 : 0.28;
        ectx.fillRect(x + 2, y + 3, w - 4, h - 5);
        ectx.globalAlpha = 1;
      }

      // Vertical brushed aluminum mullion
      ctx.fillStyle = '#2c3a54';
      ctx.fillRect(c * cellW, r * cellH, 3, cellH);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 8;

  return { map, emissiveMap };
}

/**
 * Generates a full-board architectural city ground texture with paved avenues,
 * subtle VPC subnet districts, concrete sidewalks, and crosswalk markings.
 */
export function createCityDioramaGroundTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1408;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Architectural poured-concrete slate plaza base
  ctx.fillStyle = '#151e30';
  ctx.fillRect(0, 0, w, h);

  // Subtle concrete paving tile grid
  const cols = 13;
  const rows = 9;
  const cw = w / cols;
  const ch = h / rows;

  // 3 Distinct Architectural VPC Subnet Districts (subtle tinted stone)
  // 1. Edge & Public Subnet (cols 0..4)
  ctx.fillStyle = 'rgba(56, 189, 248, 0.055)';
  ctx.fillRect(16, 16, cw * 4.85, h - 32);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 16, cw * 4.85, h - 32);

  // 2. Private App / Compute Tier (cols 5..7)
  ctx.fillStyle = 'rgba(249, 115, 22, 0.045)';
  ctx.fillRect(cw * 5.05, 16, cw * 2.85, h - 32);
  ctx.strokeStyle = 'rgba(251, 146, 60, 0.22)';
  ctx.strokeRect(cw * 5.05, 16, cw * 2.85, h - 32);

  // 3. Data & Bedrock AI Tier (cols 8..12)
  ctx.fillStyle = 'rgba(16, 185, 129, 0.05)';
  ctx.fillRect(cw * 8.1, 16, w - cw * 8.1 - 16, h - 32);
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.24)';
  ctx.strokeRect(cw * 8.1, 16, w - cw * 8.1 - 16, h - 32);

  // Dark asphalt city avenues between major blocks
  const roadCols = [2, 5, 8, 10];
  const roadRows = [4];
  ctx.fillStyle = '#0d1320';
  for (const rc of roadCols) {
    ctx.fillRect(rc * cw - 18, 0, 36, h);
  }
  for (const rr of roadRows) {
    ctx.fillRect(0, rr * ch - 18, w, 36);
  }

  // Crisp dashed center lane markings on avenues
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 14]);
  for (const rc of roadCols) {
    ctx.beginPath();
    ctx.moveTo(rc * cw, 0);
    ctx.lineTo(rc * cw, h);
    ctx.stroke();
  }
  for (const rr of roadRows) {
    ctx.beginPath();
    ctx.moveTo(0, rr * ch);
    ctx.lineTo(w, rr * ch);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Subtle architectural tile seams
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1.5;
  for (let c = 1; c < cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * cw, 0);
    ctx.lineTo(c * cw, h);
    ctx.stroke();
  }
  for (let r = 1; r < rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * ch);
    ctx.lineTo(w, r * ch);
    ctx.stroke();
  }

  // Etched architectural VPC District labels along front edge
  ctx.font = '700 22px Inter, -apple-system, sans-serif';
  ctx.fillStyle = 'rgba(125, 211, 252, 0.48)';
  ctx.fillText('PUBLIC / EDGE SUBNET', 38, h - 34);
  ctx.fillStyle = 'rgba(253, 186, 116, 0.48)';
  ctx.fillText('PRIVATE COMPUTE TIER', cw * 5.18, h - 34);
  ctx.fillStyle = 'rgba(110, 231, 183, 0.48)';
  ctx.fillText('DATA & BEDROCK AI TIER', cw * 8.25, h - 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
