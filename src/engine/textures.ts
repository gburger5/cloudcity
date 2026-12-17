import * as THREE from 'three';

/**
 * Generates a high-resolution procedural architectural glass curtain-wall +
 * illuminated datacenter server-rack facade texture.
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

  // Dark anodized steel base
  ctx.fillStyle = '#0c1220';
  ctx.fillRect(0, 0, size, size);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 16;
  const padX = 8;
  const padY = 6;
  const cellW = size / cols;
  const cellH = size / rows;

  // Deterministic pseudo-random for crisp architectural window lighting
  let seed = accentHex.split('').reduce((a, c) => a + c.charCodeAt(0), 17);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    // Structural horizontal floor slab mullion
    ctx.fillStyle = '#182235';
    ctx.fillRect(0, r * cellH, size, 4);

    for (let c = 0; c < cols; c++) {
      const x = c * cellW + padX / 2;
      const y = r * cellH + padY / 2 + 2;
      const w = cellW - padX;
      const h = cellH - padY - 2;

      const lit = rand();
      // Glass pane base
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, '#16233a');
      grad.addColorStop(1, '#0b1323');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      if (lit > 0.62) {
        const isAccent = lit > 0.84;
        const glow = isAccent ? accentHex : '#bae6fd';
        ctx.fillStyle = glow;
        ctx.globalAlpha = isAccent ? 0.55 : 0.28;
        ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
        ctx.globalAlpha = 1;

        ectx.fillStyle = glow;
        ectx.globalAlpha = isAccent ? 0.85 : 0.35;
        ectx.fillRect(x + 2, y + 2, w - 4, h - 4);
        ectx.globalAlpha = 1;
      }

      // Subtle vertical steel mullion highlight
      ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.fillRect(c * cellW, r * cellH, 2, cellH);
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
 * Generates a high-craft dark architectural floor tile texture with
 * subtle micro-grid bevels and brushed metallic grain.
 */
export function createCityFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070c18';
  ctx.fillRect(0, 0, size, size);

  // Subtle brushed slate tile border
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  // Inner architectural sub-grid
  ctx.strokeStyle = 'rgba(30, 58, 95, 0.25)';
  ctx.lineWidth = 1;
  const step = size / 4;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }

  // Corner precision fiducial crosses
  ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.fillRect(10, 10, 6, 2);
  ctx.fillRect(10, 10, 2, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(13, 9);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
