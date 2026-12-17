import * as THREE from 'three';

/**
 * Generates a refined architectural facade texture in light matte clay/glass
 * (inspired by VeloHub / architectural scale models on Dribbble).
 */
export function createClayFacadeTexture(accentHex: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Matte architectural porcelain/clay concrete base
  ctx.fillStyle = '#edf1f8';
  ctx.fillRect(0, 0, size, size);

  const cols = 6;
  const rows = 10;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    // Crisp floor slab recess shadow
    ctx.fillStyle = '#d8e1f0';
    ctx.fillRect(0, r * ch, size, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, r * ch + 6, size, 2);

    for (let c = 0; c < cols; c++) {
      const x = c * cw + 8;
      const y = r * ch + 11;
      const w = cw - 16;
      const h = ch - 16;

      // Soft architectural cool-slate tinted window glass
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, '#9db2d4');
      grad.addColorStop(1, '#7c93ba');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 4);
      ctx.fill();

      // Subtle diagonal daylight sky reflection
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 2);
      ctx.lineTo(x + w * 0.65, y + 2);
      ctx.lineTo(x + 2, y + h * 0.6);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Subtle top architectural accent band
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.85;
  ctx.fillRect(0, 0, size, 12);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates a bright, soft matte architectural clay diorama ground (VeloHub style)
 * with clean paved avenues, subtle periwinkle VPC subnet zones, and crisp typography.
 */
export function createClayGroundTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1408;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Soft cool alabaster / architectural clay plaza
  ctx.fillStyle = '#e7edf7';
  ctx.fillRect(0, 0, w, h);

  const cols = 13;
  const rows = 9;
  const cw = w / cols;
  const ch = h / rows;

  // 3 Soft Tinted VPC Subnet Zones
  // 1. Public / Edge Subnet
  ctx.fillStyle = 'rgba(91, 108, 255, 0.06)';
  ctx.beginPath();
  ctx.roundRect(24, 24, cw * 4.82, h - 48, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(91, 108, 255, 0.22)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 2. Private Compute Tier
  ctx.fillStyle = 'rgba(249, 115, 22, 0.05)';
  ctx.beginPath();
  ctx.roundRect(cw * 5.06, 24, cw * 2.84, h - 48, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.22)';
  ctx.stroke();

  // 3. Data & Bedrock AI Tier
  ctx.fillStyle = 'rgba(16, 185, 129, 0.055)';
  ctx.beginPath();
  ctx.roundRect(cw * 8.12, 24, w - cw * 8.12 - 24, h - 48, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.24)';
  ctx.stroke();

  // Clean light-slate paved avenues
  const roadCols = [2, 5, 8, 10];
  const roadRows = [4];
  ctx.fillStyle = '#d7e0ef';
  for (const rc of roadCols) {
    ctx.fillRect(rc * cw - 20, 0, 40, h);
  }
  for (const rr of roadRows) {
    ctx.fillRect(0, rr * ch - 20, w, 40);
  }

  // Crisp white architectural dashed lane markings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([16, 16]);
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
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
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

  // Crisp muted slate VPC labels
  ctx.font = '700 22px Inter, -apple-system, sans-serif';
  ctx.fillStyle = 'rgba(71, 85, 105, 0.65)';
  ctx.fillText('PUBLIC / EDGE SUBNET', 48, h - 42);
  ctx.fillText('PRIVATE COMPUTE TIER', cw * 5.2, h - 42);
  ctx.fillText('DATA & BEDROCK AI TIER', cw * 8.26, h - 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
