import { Texture } from 'pixi.js';

/** Soft radial gradient disc (white core fading out) — tinted at use site. */
export function radialTexture(size = 256): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/** Simple value-noise FBM for marble veins. */
function fbm(x: number, y: number, seedA: number, seedB: number): number {
  let v = 0;
  let amp = 0.5;
  let fx = x, fy = y;
  for (let o = 0; o < 4; o++) {
    v += amp * (Math.sin(fx * seedA + Math.cos(fy * seedB)) * Math.cos(fy * seedA * 0.7 + Math.sin(fx * seedB)));
    amp *= 0.5;
    fx *= 2.1;
    fy *= 2.1;
  }
  return v; // roughly -1..1
}

/**
 * Veined marble tile. `base`/`vein` are [r,g,b]. Used for board squares —
 * light squares read as aged marble, dark as polished walnut/porphyry.
 */
export function marbleTexture(
  base: [number, number, number],
  vein: [number, number, number],
  size = 128,
  veinSharpness = 3.5,
): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x / size * 3, y / size * 3, 4.7, 3.3);
      // sharpen into thin veins
      let t = Math.abs(Math.sin((x / size + y / size) * 2.2 + n * veinSharpness));
      t = Math.pow(t, 2.2);
      const grain = fbm(x / size * 9, y / size * 9, 7.3, 5.1) * 0.06;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = vein[c] + (base[c] - vein[c]) * t + grain * 255;
        img.data[i + c] = Math.max(0, Math.min(255, v));
      }
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return Texture.from(canvas);
}

/** Blobby fog texture: several overlapping soft circles. */
export function fogTexture(size = 512): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = size * (0.12 + Math.random() * 0.22);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return Texture.from(canvas);
}
