import * as THREE from 'three';

/**
 * Generates a high-contrast architectural porcelain + dark-tinted glass facade
 * so buildings pop crisply against the slate diorama ground.
 */
export function createClayFacadeTexture(accentHex: string): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Crisp bright architectural white-concrete shell
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, size, size);

  const cols = 6;
  const rows = 10;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, r * ch, size, 6);

    for (let c = 0; c < cols; c++) {
      const x = c * cw + 7;
      const y = r * ch + 10;
      const w = cw - 14;
      const h = ch - 15;

      // Deep slate architectural window glass (high contrast!)
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, '#334155');
      grad.addColorStop(1, '#1e293b');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 3);
      ctx.fill();

      // Clean sky reflection slash
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 2);
      ctx.lineTo(x + w * 0.6, y + 2);
      ctx.lineTo(x + 2, y + h * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Bold AWS service color roof cornice band
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, size, 18);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * High-contrast architectural slate-stone ground with darker asphalt avenues
 * so bright white buildings & colored AWS accents pop dramatically.
 */
export function createClayGroundTexture(): THREE.CanvasTexture {
  const w = 2048;
  const h = 1408;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich mid-cool architectural concrete stone (creates strong contrast under white buildings!)
  ctx.fillStyle = '#cdd6e4';
  ctx.fillRect(0, 0, w, h);

  const cols = 13;
  const rows = 9;
  const cw = w / cols;
  const ch = h / rows;

  // 3 Distinct VPC Subnet Districts
  ctx.fillStyle = 'rgba(91, 108, 255, 0.08)';
  ctx.beginPath();
  ctx.roundRect(24, 24, cw * 4.82, h - 48, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(91, 108, 255, 0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = 'rgba(234, 88, 12, 0.065)';
  ctx.beginPath();
  ctx.roundRect(cw * 5.06, 24, cw * 2.84, h - 48, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(234, 88, 12, 0.32)';
  ctx.stroke();

  ctx.fillStyle = 'rgba(5, 150, 105, 0.075)';
  ctx.beginPath();
  ctx.roundRect(cw * 8.12, 24, w - cw * 8.12 - 24, h - 48, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(5, 150, 105, 0.35)';
  ctx.stroke();

  // Crisp slate-charcoal paved city avenues
  const roadCols = [2, 5, 8, 10];
  const roadRows = [4];
  ctx.fillStyle = '#9aa7bc';
  for (const rc of roadCols) ctx.fillRect(rc * cw - 20, 0, 40, h);
  for (const rr of roadRows) ctx.fillRect(0, rr * ch - 20, w, 40);

  // Crisp white dashed road lines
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

  // Clean etched VPC subnet typography
  ctx.font = '800 22px Inter, -apple-system, sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('PUBLIC / EDGE SUBNET', 46, h - 42);
  ctx.fillText('PRIVATE COMPUTE TIER', cw * 5.2, h - 42);
  ctx.fillText('DATA & BEDROCK AI TIER', cw * 8.26, h - 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
