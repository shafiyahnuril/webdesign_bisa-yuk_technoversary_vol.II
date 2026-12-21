import * as THREE from "three";
import { createRng } from "../../../../stage/util/rng";

export interface CoralPbrMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose(): void;
}

interface TextureRecipe {
  size: number;
  seed: number;
  normalStrength: number;
  repeatX: number;
  repeatY: number;
  sampleHeight(u: number, v: number, noise: number): number;
  sampleAlbedo(u: number, v: number, h: number, noise: number): [number, number, number];
  sampleRoughness(u: number, v: number, h: number, noise: number): number;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function wrapTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Bangkitkan paket tekstur PBR prosedural (albedo, normal, roughness) dari satu medan tinggi
 * agar pori polip, alur kapur, dan variasi kekasaran selaras sempurna.
 */
function buildPbrMaps(recipe: TextureRecipe): CoralPbrMaps {
  const { size, seed, normalStrength, repeatX, repeatY } = recipe;
  const heights = new Float32Array(size * size);
  const randH = createRng(seed);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      heights[y * size + x] = Math.max(0, Math.min(1, recipe.sampleHeight(u, v, randH())));
    }
  }

  const hAt = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx]!;
  };

  const makeCanvas = (
    fill: (x: number, y: number, rand: () => number) => [number, number, number],
    localSeed: number,
  ): HTMLCanvasElement => {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Konteks kanvas 2D tidak tersedia untuk tekstur karang");

    const rand = createRng(localSeed);
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const [r, g, b] = fill(x, y, rand);
        const idx = (y * size + x) * 4;
        data[idx] = clampByte(r);
        data[idx + 1] = clampByte(g);
        data[idx + 2] = clampByte(b);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  };

  const mapCanvas = makeCanvas(
    (x, y, rand) => recipe.sampleAlbedo(x / size, y / size, hAt(x, y), rand()),
    seed + 17,
  );
  const normalCanvas = makeCanvas((x, y) => {
    // Gradien Sobel ringan agar normal polip dan alur tajam tanpa artefak tangga
    const tl = hAt(x - 1, y - 1);
    const t = hAt(x, y - 1);
    const tr = hAt(x + 1, y - 1);
    const l = hAt(x - 1, y);
    const r = hAt(x + 1, y);
    const bl = hAt(x - 1, y + 1);
    const b = hAt(x, y + 1);
    const br = hAt(x + 1, y + 1);
    const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * 0.25 * normalStrength;
    const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * 0.25 * normalStrength;
    const len = Math.hypot(dx, dy, 1) || 1;
    return [
      ((-dx / len) * 0.5 + 0.5) * 255,
      ((-dy / len) * 0.5 + 0.5) * 255,
      (1 / len) * 127.5 + 127.5,
    ];
  }, seed + 31);
  const roughCanvas = makeCanvas((x, y, rand) => {
    const val =
      Math.max(0, Math.min(1, recipe.sampleRoughness(x / size, y / size, hAt(x, y), rand()))) * 255;
    return [val, val, val];
  }, seed + 53);

  const map = wrapTexture(mapCanvas, THREE.SRGBColorSpace, repeatX, repeatY);
  const normalMap = wrapTexture(normalCanvas, THREE.NoColorSpace, repeatX, repeatY);
  const roughnessMap = wrapTexture(roughCanvas, THREE.NoColorSpace, repeatX, repeatY);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose() {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/** Hash periodik deterministik untuk mengacak posisi kaliks polip tanpa sambungan tepi. */
function tileHash(ix: number, iy: number, period: number, salt: number): number {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  const n = Math.sin(wx * 127.1 + wy * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Medan polip/kaliks tabung mikro (verrucae Acropora) yang mulus di tepi UV. */
function sampleCoralliteField(
  u: number,
  v: number,
  cells: number,
  salt: number,
): { cup: number; rim: number } {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let minDist = 9;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const jx = 0.2 + 0.6 * tileHash(cx, cy, cells, salt);
      const jy = 0.2 + 0.6 * tileHash(cx, cy, cells, salt + 19);
      const dist = Math.hypot(cx + jx - gx, cy + jy - gy);
      if (dist < minDist) minDist = dist;
    }
  }

  // Cincin kapur terangkat mengelilingi lubang mulut polip di pusat sel
  const rim = Math.exp(-Math.pow((minDist - 0.27) / 0.11, 2));
  const cup = Math.exp(-minDist * minDist * 26);
  return { cup, rim };
}

/** Tekstur karang bercabang (staghorn): kaliks polip menonjol, pori kapur, dan alur longitudinal. */
export function makeStaghornPbrSet(size = 512): CoralPbrMaps {
  return buildPbrMaps({
    size,
    seed: 1401,
    normalStrength: 4.2,
    repeatX: 2,
    repeatY: 4,
    sampleHeight(u, v, n) {
      const macro = sampleCoralliteField(u, v, 14, 3);
      const micro = sampleCoralliteField(u, v, 32, 11);
      const rib = 0.045 * Math.sin(u * Math.PI * 24 + Math.sin(v * Math.PI * 6) * 0.7);
      return (
        0.52 +
        macro.rim * 0.24 -
        macro.cup * 0.28 +
        micro.rim * 0.07 -
        micro.cup * 0.09 +
        rib +
        (n - 0.5) * 0.06
      );
    },
    sampleAlbedo(_u, _v, h, n) {
      // Multiplier terang-netral agar warna pigmen koloni dan gradien vertex tetap akurat
      const base = 186 + h * 76 + (n - 0.5) * 10;
      return [base, base * 0.99, base * 0.96];
    },
    sampleRoughness(_u, _v, h, n) {
      // Celah polip lembab sedikit lebih licin; tepi kapur lebih kasar
      return 0.54 + h * 0.36 + (n - 0.5) * 0.05;
    },
  });
}

/** Tekstur karang otak/masif: septa bergerigi melintang, lembah dalam, dan bintik kapur. */
export function makeBrainCoralPbrSet(size = 512): CoralPbrMaps {
  return buildPbrMaps({
    size,
    seed: 1409,
    normalStrength: 4.6,
    repeatX: 3,
    repeatY: 2,
    sampleHeight(u, v, n) {
      const warp = Math.sin(v * Math.PI * 6) * 0.14 + Math.cos(u * Math.PI * 4) * 0.1;
      const groove = Math.sin((u + warp) * Math.PI * 16 + Math.sin(v * Math.PI * 10) * 1.4);
      const ridge = Math.pow(Math.abs(groove), 0.65);
      // Septa halus melintang di sepanjang dinding alur karang otak
      const septa = Math.sin((v * 52 + u * 8) * Math.PI * 2) * 0.09 * (1 - ridge * 0.45);
      const pores = sampleCoralliteField(u, v, 28, 29);
      return 0.34 + ridge * 0.44 + septa - pores.cup * 0.1 + (n - 0.5) * 0.06;
    },
    sampleAlbedo(_u, _v, h, n) {
      const base = 172 + h * 92 + (n - 0.5) * 10;
      return [base, base * 0.99, base * 0.96];
    },
    sampleRoughness(_u, _v, h, n) {
      return 0.52 + h * 0.38 + (n - 0.5) * 0.05;
    },
  });
}

/** Tekstur karang meja: riak pertumbuhan konsentris, rosette polip rapat, dan kapur berpori. */
export function makeTableCoralPbrSet(size = 512): CoralPbrMaps {
  return buildPbrMaps({
    size,
    seed: 1423,
    normalStrength: 3.9,
    repeatX: 2,
    repeatY: 2,
    sampleHeight(u, v, n) {
      const dx = u - 0.5;
      const dy = v - 0.5;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const growthRings = 0.09 * Math.sin(r * Math.PI * 26 + Math.sin(ang * 7) * 0.6);
      const radialRibs = 0.07 * Math.sin(ang * 36 + r * 14);
      const polyps = sampleCoralliteField(u, v, 22, 41);
      return (
        0.5 + growthRings + radialRibs + polyps.rim * 0.18 - polyps.cup * 0.22 + (n - 0.5) * 0.06
      );
    },
    sampleAlbedo(_u, _v, h, n) {
      const base = 182 + h * 80 + (n - 0.5) * 9;
      return [base, base * 0.99, base * 0.96];
    },
    sampleRoughness(_u, _v, h, n) {
      return 0.58 + h * 0.32 + (n - 0.5) * 0.05;
    },
  });
}

/** Tekstur batu karang kapur: lapisan retak, lubang erosi hayati, dan patina alga tipis. */
export function makeReefRockPbrSet(size = 256): CoralPbrMaps {
  return buildPbrMaps({
    size,
    seed: 1439,
    normalStrength: 3.6,
    repeatX: 2,
    repeatY: 2,
    sampleHeight(u, v, n) {
      const strata = 0.16 * Math.sin(v * Math.PI * 10 + Math.sin(u * Math.PI * 6) * 1.1);
      const crag = 0.14 * Math.cos(u * Math.PI * 14 - v * Math.PI * 8);
      const pits = sampleCoralliteField(u, v, 12, 57);
      return 0.52 + strata + crag - pits.cup * 0.24 + (n - 0.5) * 0.14;
    },
    sampleAlbedo(_u, _v, h, n) {
      // Nuansa batu kapur laut #787563 dengan variasi gelap-terang natural
      const shade = 0.72 + h * 0.44 + (n - 0.5) * 0.07;
      return [120 * shade, 117 * shade, 99 * shade];
    },
    sampleRoughness(_u, _v, h, n) {
      return 0.78 + (1 - h) * 0.16 + (n - 0.5) * 0.05;
    },
  });
}

/** Tekstur dasar pasir terumbu: riak arus bergelombang dan butiran pecahan karang/cangkang. */
export function makeSeabedSandPbrSet(size = 512): CoralPbrMaps {
  return buildPbrMaps({
    size,
    seed: 1451,
    normalStrength: 2.8,
    repeatX: 6,
    repeatY: 4,
    sampleHeight(u, v, n) {
      // Riak pasir arus laut asimetris
      const phase =
        u * Math.PI * 14 +
        Math.sin(v * Math.PI * 4) * 1.15 +
        Math.cos(u * Math.PI * 2 + v * Math.PI * 6) * 0.45;
      const ripple = 0.5 + 0.22 * Math.sin(phase) + 0.06 * Math.sin(phase * 2 + 0.5);
      const shellGrit = n > 0.94 ? 0.14 : (n - 0.5) * 0.08;
      return ripple + shellGrit;
    },
    sampleAlbedo(_u, _v, h, n) {
      // Palet pasir dasar laut #A49A80 + serpihan kapur terang tipis
      const fleck = n > 0.95 ? 24 : (n - 0.5) * 10;
      const shade = 0.86 + h * 0.22;
      return [164 * shade + fleck, 154 * shade + fleck * 0.96, 128 * shade + fleck * 0.88];
    },
    sampleRoughness(_u, _v, h, n) {
      return 0.84 + (1 - h) * 0.12 + (n - 0.5) * 0.04;
    },
  });
}
