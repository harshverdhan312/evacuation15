import * as THREE from 'three';

function createCanvas(size = 256): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

/**
 * Lightweight zero-download PBR-friendly procedural textures for Apartment 4B
 * so M4 looks cohesive and lived-in before Blender/KTX2 asset pass in M8.
 */
export function makeWoodFloorTexture(repeatX = 4, repeatY = 3): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256);
  if (ctx) {
    ctx.fillStyle = '#6d4e37';
    ctx.fillRect(0, 0, 256, 256);
    const plankCount = 6;
    const h = 256 / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const shade = 92 + ((i * 19) % 24);
      ctx.fillStyle = `rgb(${shade + 20}, ${shade - 12}, ${shade - 38})`;
      ctx.fillRect(0, i * h, 256, h - 2);
      ctx.fillStyle = 'rgba(30, 18, 10, 0.35)';
      ctx.fillRect(0, i * h + h - 2, 256, 2);
      // Subtle grain streaks.
      ctx.strokeStyle = 'rgba(55, 34, 18, 0.16)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 6; g++) {
        const y = i * h + 5 + g * 6;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(80, y + (g % 2 === 0 ? 3 : -2), 170, y - 2, 256, y + 1);
        ctx.stroke();
      }
      // Vertical seam offset per plank row.
      const seamX = (i * 97 + 40) % 256;
      ctx.fillStyle = 'rgba(30, 18, 10, 0.3)';
      ctx.fillRect(seamX, i * h, 2, h);
    }
  }
  return finalizeTexture(canvas, repeatX, repeatY);
}

export function makePlasterWallTexture(
  baseHex = '#cbc4b9',
  repeatX = 2,
  repeatY = 1
): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256);
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 650; i++) {
      const x = (i * 73) % 256;
      const y = (i * 139) % 256;
      const a = 0.02 + ((i * 7) % 10) * 0.003;
      ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${a})` : `rgba(40,35,30,${a})`;
      ctx.fillRect(x, y, 4 + (i % 5), 3 + (i % 4));
    }
  }
  return finalizeTexture(canvas, repeatX, repeatY);
}

export function makeTileTexture(
  baseHex = '#c7cccd',
  groutHex = '#8d9497',
  repeatX = 3,
  repeatY = 3
): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256);
  if (ctx) {
    ctx.fillStyle = groutHex;
    ctx.fillRect(0, 0, 256, 256);
    const cells = 4;
    const step = 256 / cells;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        ctx.fillStyle = baseHex;
        ctx.fillRect(c * step + 3, r * step + 3, step - 6, step - 6);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(c * step + 3, r * step + 3, step - 6, 8);
      }
    }
  }
  return finalizeTexture(canvas, repeatX, repeatY);
}

export function makeRugTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256);
  if (ctx) {
    ctx.fillStyle = '#334151';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#c89b63';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, 220, 220);
    ctx.strokeStyle = 'rgba(220, 228, 235, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(32, 32, 192, 192);
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(0, i * 2.1, 256, 1);
    }
  }
  return finalizeTexture(canvas, 1, 1);
}

export function makeEvacMapTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512);
  if (ctx) {
    ctx.fillStyle = '#e6e0d2';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#2d3741';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, 472, 472);

    ctx.fillStyle = '#1b222c';
    ctx.font = '700 28px system-ui, sans-serif';
    ctx.fillText('PORT HALCYON · DISTRICT 4', 44, 70);

    // Street grid lines.
    ctx.strokeStyle = '#9aa2a8';
    ctx.lineWidth = 6;
    for (let y = 140; y <= 400; y += 64) {
      ctx.beginPath();
      ctx.moveTo(48, y);
      ctx.lineTo(464, y);
      ctx.stroke();
    }
    for (let x = 90; x <= 420; x += 82) {
      ctx.beginPath();
      ctx.moveTo(x, 110);
      ctx.lineTo(x, 420);
      ctx.stroke();
    }

    // Highlighted NE evacuation route to E-15.
    ctx.strokeStyle = '#d83a2e';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(110, 390);
    ctx.lineTo(254, 390);
    ctx.lineTo(254, 204);
    ctx.lineTo(420, 140);
    ctx.stroke();

    // Start marker ("YOU").
    ctx.fillStyle = '#2e7bff';
    ctx.beginPath();
    ctx.arc(110, 390, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b222c';
    ctx.font = '700 18px monospace';
    ctx.fillText('APT 4B', 72, 434);

    // E-15 marker.
    ctx.fillStyle = '#e89d3c';
    ctx.beginPath();
    ctx.arc(420, 140, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#11151b';
    ctx.font = '700 18px monospace';
    ctx.fillText('E-15', 398, 146);
    ctx.fillText('15 KM NE ↗', 330, 108);
  }
  return finalizeTexture(canvas, 1, 1);
}

export function makeSkylineWindowTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256);
  if (ctx) {
    ctx.fillStyle = '#33404e';
    ctx.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 16; r++) {
      for (let c = 0; c < 8; c++) {
        const lit = ((r * 7 + c * 13) % 11) === 0;
        ctx.fillStyle = lit ? '#d9bc86' : '#26313d';
        ctx.fillRect(c * 30 + 10, r * 15 + 6, 16, 8);
      }
    }
  }
  return finalizeTexture(canvas, 1, 1);
}

export function makeSmokePuffTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256);
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 122);
    grad.addColorStop(0, 'rgba(62, 66, 72, 0.72)');
    grad.addColorStop(0.55, 'rgba(84, 88, 96, 0.34)');
    grad.addColorStop(1, 'rgba(110, 118, 128, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeStickyNotesTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256);
  if (ctx) {
    ctx.fillStyle = '#cfd4d8';
    ctx.fillRect(0, 0, 256, 256);
    const notes: Array<[number, number, string, string]> = [
      [26, 32, '#f2d96b', 'RENT DUE'],
      [126, 40, '#9bd6e8', 'CALL MAYA'],
      [42, 130, '#f29f85', 'DENTIST THU'],
    ];
    for (const [x, y, bg, txt] of notes) {
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, 86, 74);
      ctx.fillStyle = '#222831';
      ctx.font = '700 13px sans-serif';
      ctx.fillText(txt, x + 8, y + 36);
    }
  }
  return finalizeTexture(canvas, 1, 1);
}

/**
 * Wet slate asphalt roughness map so streetlights & police strobes shimmer
 * naturally across rain-damp street puddles.
 */
export function makeWetAsphaltRoughnessTexture(repeatX = 4, repeatY = 6): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256);
  if (ctx) {
    ctx.fillStyle = '#d4d4d4'; // Matte dry asphalt
    ctx.fillRect(0, 0, 256, 256);
    // Subtle dark glossy puddle patches.
    const puddles: Array<[number, number, number]> = [
      [72, 80, 48],
      [182, 162, 54],
      [110, 214, 34],
      [205, 58, 30],
    ];
    for (const [x, y, r] of puddles) {
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, '#2a2a2a');
      g.addColorStop(0.65, '#4c4c4c');
      g.addColorStop(1, 'rgba(212,212,212,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return finalizeTexture(canvas, repeatX, repeatY);
}
