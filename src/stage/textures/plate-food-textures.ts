import * as THREE from "three";
import { createRng } from "../util/rng";

export interface PlateFoodPbrMaps {
  map: THREE.CanvasTexture | null;
  normalMap: THREE.CanvasTexture | null;
  roughnessMap: THREE.CanvasTexture | null;
  dispose(): void;
}

interface Recipe {
  key: string;
  size: number;
  seed: number;
  normalStrength: number;
  repeatX: number;
  repeatY: number;
  sampleHeight(u: number, v: number, noise: number): number;
  sampleAlbedo(u: number, v: number, h: number, noise: number): [number, number, number];
  sampleRoughness(u: number, v: number, h: number, noise: number): number;
}

const heightCache = new Map<string, Float32Array>();
const pixelCache = new Map<string, Uint8ClampedArray>();

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function renderTex(
  cacheKey: string,
  size: number,
  colorSpace: THREE.ColorSpace,
  repeatX: number,
  repeatY: number,
  seed: number,
  fill: (x: number, y: number, rand: () => number) => [number, number, number],
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  if (typeof ctx.createImageData === "function" && typeof ctx.putImageData === "function") {
    let data = pixelCache.get(cacheKey);
    if (!data) {
      const rand = createRng(seed);
      data = new Uint8ClampedArray(size * size * 4);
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
      pixelCache.set(cacheKey, data);
    }
    const img = ctx.createImageData(size, size);
    img.data.set(data);
    ctx.putImageData(img, 0, 0);
  } else {
    const rand = createRng(seed);
    const [r, g, b] = fill(size >> 1, size >> 1, rand);
    ctx.fillStyle = `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function buildFoodPbr(recipe: Recipe): PlateFoodPbrMaps {
  const { key, size, seed, normalStrength, repeatX, repeatY } = recipe;
  if (typeof document === "undefined") {
    return { map: null, normalMap: null, roughnessMap: null, dispose() {} };
  }

  const hKey = `${key}:h:${size}`;
  let heights = heightCache.get(hKey);
  if (!heights) {
    heights = new Float32Array(size * size);
    const rand = createRng(seed);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        heights[y * size + x] = Math.max(0, Math.min(1, recipe.sampleHeight(u, v, rand())));
      }
    }
    heightCache.set(hKey, heights);
  }

  const hAt = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights![wy * size + wx]!;
  };

  const map = renderTex(
    `${key}:map:${size}`,
    size,
    THREE.SRGBColorSpace,
    repeatX,
    repeatY,
    seed + 11,
    (x, y, rand) => recipe.sampleAlbedo(x / size, y / size, hAt(x, y), rand()),
  );

  const normalMap = renderTex(
    `${key}:nrm:${size}`,
    size,
    THREE.NoColorSpace,
    repeatX,
    repeatY,
    seed + 23,
    (x, y) => {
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
        ((1 / len) * 0.5 + 0.5) * 255,
      ];
    },
  );

  const roughnessMap = renderTex(
    `${key}:rgh:${size}`,
    size,
    THREE.NoColorSpace,
    repeatX,
    repeatY,
    seed + 37,
    (x, y, rand) => {
      const val =
        Math.max(0, Math.min(1, recipe.sampleRoughness(x / size, y / size, hAt(x, y), rand()))) *
        255;
      return [val, val, val];
    },
  );

  return {
    map,
    normalMap,
    roughnessMap,
    dispose() {
      map?.dispose();
      normalMap?.dispose();
      roughnessMap?.dispose();
    },
  };
}

/**
 * Tekstur piring keramik stoneware/porselen berglasir: guratan roda putar konsentris super halus,
 * bintik mineral keramik tipis, bibir glasir lembut, dan kekasaran rendah untuk pantulan kaca.
 */
export function makeCeramicPlatePbrSet(size = 256): PlateFoodPbrMaps {
  return buildFoodPbr({
    key: "plate-ceramic-glaze",
    size,
    seed: 4101,
    normalStrength: 1.6,
    repeatX: 1,
    repeatY: 1,
    sampleHeight(u, v, n) {
      const throwRing = 0.08 * Math.sin(v * Math.PI * 36) + 0.04 * Math.sin(v * Math.PI * 14);
      const glazeWave = 0.03 * Math.sin(u * Math.PI * 8 + v * Math.PI * 6);
      const mineralSpeck = n > 0.982 ? -0.18 : (n - 0.5) * 0.04;
      return 0.52 + throwRing + glazeWave + mineralSpeck;
    },
    sampleAlbedo(_u, v, h, n) {
      // Keramik putih-tulang/porselen dingin dengan bintik mineral stoneware halus & bibir tipis
      const speck = n > 0.982 ? -34 : (n - 0.5) * 5;
      const rimBand = Math.exp(-Math.pow((v - 0.44) / 0.055, 2));
      const shade = 0.95 + (h - 0.5) * 0.09 - rimBand * 0.045;
      return [234 * shade + speck, 232 * shade + speck, 228 * shade + speck * 0.92];
    },
    sampleRoughness(_u, v, h) {
      // Glasir halus mengilap (0.14..0.24), sedikit lebih satin di bibir
      const rimBand = Math.exp(-Math.pow((v - 0.44) / 0.06, 2));
      return 0.15 + (1 - h) * 0.1 + rimBand * 0.08;
    },
  });
}

/**
 * Tekstur filet salmon realistis bermarmer (myomere + myosepta lemak halus + serat otot):
 * palet salmon natural sedikit terdesaturasi agar harmonis di bawah cahaya dingin Bab 6,
 * tetapi tetap sangat nyata dengan serat daging basah, marmer putih krem, dan tepi panggang tipis.
 */
export function makeRealisticSalmonPbrSet(size = 384): PlateFoodPbrMaps {
  const sampleMyomere = (u: number, v: number) => {
    // Lengkungan pita otot salmon berbentuk chevron lembut di sepanjang potongan loin
    const chevron = Math.pow(Math.abs(v - 0.48), 1.35) * 1.15;
    const phase = u * 8.5 - chevron + Math.sin(v * Math.PI * 2.4) * 0.28;
    const s = Math.sin(phase * Math.PI);
    // Garis lemak myosepta tipis dan tajam di antara serpihan otot
    const fatSeam = Math.pow(Math.max(0, 1 - Math.abs(s) * 4.4), 1.6);
    const flakeBody = Math.pow(Math.abs(s), 0.42);
    // Serat mikro sejajar diagonal dalam setiap pita otot
    const muscleFiber = Math.sin((u * 68 + v * 26) * Math.PI) * 0.5 + 0.5;
    return { fatSeam, flakeBody, muscleFiber };
  };

  return buildFoodPbr({
    key: "food-salmon-fillet",
    size,
    seed: 4211,
    normalStrength: 5.2,
    repeatX: 1,
    repeatY: 1,
    sampleHeight(u, v, n) {
      const { fatSeam, flakeBody, muscleFiber } = sampleMyomere(u, v);
      const edgeDist = Math.hypot((u - 0.5) * 1.6, (v - 0.5) * 1.9);
      const edgeCrust = THREE.MathUtils.smoothstep(edgeDist, 0.58, 0.92);
      return (
        0.34 +
        flakeBody * 0.36 -
        fatSeam * 0.22 +
        muscleFiber * 0.08 +
        edgeCrust * 0.14 +
        (n - 0.5) * 0.07
      );
    },
    sampleAlbedo(u, v, h, n) {
      const { fatSeam, flakeBody, muscleFiber } = sampleMyomere(u, v);
      const edgeDist = Math.hypot((u - 0.5) * 1.65, (v - 0.5) * 1.95);
      const searMix = THREE.MathUtils.smoothstep(edgeDist, 0.62, 0.95);
      // Variasi alami daging punggung lebih padat vs perut lebih berlemak
      const bellyFat = THREE.MathUtils.smoothstep(v, 0.65, 0.95) * 0.18;

      // Daging salmon muted natural (#BE7B6E) + marmer lemak lembut (#EADBD2) + serat halus
      let r = 186 + fatSeam * 48 + bellyFat * 26 + (muscleFiber - 0.5) * 14 + (n - 0.5) * 10;
      let g = 118 + fatSeam * 98 + bellyFat * 48 + (muscleFiber - 0.5) * 12 + (n - 0.5) * 9;
      let b = 108 + fatSeam * 98 + bellyFat * 52 + (muscleFiber - 0.5) * 12 + (n - 0.5) * 9;

      // Sedikit karamelisasi panggang lembut di tepi luar (tanpa oranye mencolok)
      r = r * (1 - searMix * 0.44) + 92 * (searMix * 0.44);
      g = g * (1 - searMix * 0.5) + 64 * (searMix * 0.5);
      b = b * (1 - searMix * 0.48) + 56 * (searMix * 0.48);

      const depth = 0.84 + flakeBody * 0.1 + h * 0.12;
      return [r * depth, g * depth, b * depth];
    },
    sampleRoughness(u, v, h, n) {
      const { fatSeam } = sampleMyomere(u, v);
      const edgeDist = Math.hypot((u - 0.5) * 1.65, (v - 0.5) * 1.95);
      const searMix = THREE.MathUtils.smoothstep(edgeDist, 0.62, 0.95);
      // Daging dan lemak basah sangat mengilap (0.16..0.28), tepi panggang lebih kering (0.58)
      return 0.18 + (1 - h) * 0.14 - fatSeam * 0.06 + searMix * 0.36 + (n - 0.5) * 0.03;
    },
  });
}

/** Kulit salmon panggang renyah dengan sisik halus gelap keperakan. */
export function makeSalmonSkinPbrSet(size = 192): PlateFoodPbrMaps {
  return buildFoodPbr({
    key: "food-salmon-skin",
    size,
    seed: 4243,
    normalStrength: 4.5,
    repeatX: 2,
    repeatY: 1,
    sampleHeight(u, v, n) {
      const gx = u * 26;
      const gy = v * 14 + (Math.floor(gx) % 2) * 0.5;
      const d = Math.hypot((gx % 1) - 0.5, (gy % 1) - 0.5);
      const scale = Math.max(0, 1 - d * 1.5);
      const blister = Math.sin(u * 19 + v * 13) * 0.12;
      return 0.4 + scale * 0.34 + blister + (n - 0.5) * 0.14;
    },
    sampleAlbedo(_u, _v, h, n) {
      const sheen = h * 46 + (n - 0.5) * 10;
      return [58 + sheen * 0.9, 54 + sheen * 0.95, 56 + sheen * 1.05];
    },
    sampleRoughness(_u, _v, h) {
      return 0.42 + (1 - h) * 0.34;
    },
  });
}

/** Baja tahan karat sikat (brushed stainless steel) dengan guratan longitudinal super halus. */
export function makeBrushedSteelPbrSet(size = 256): PlateFoodPbrMaps {
  return buildFoodPbr({
    key: "plate-brushed-steel",
    size,
    seed: 4309,
    normalStrength: 2.8,
    repeatX: 1,
    repeatY: 3,
    sampleHeight(u, v, n) {
      const microBrush = Math.sin(u * Math.PI * 160 + Math.sin(v * Math.PI * 6) * 0.3) * 0.18;
      const streak = Math.sin(u * Math.PI * 42) * 0.12;
      return 0.5 + microBrush + streak + (n - 0.5) * 0.14;
    },
    sampleAlbedo(_u, _v, h) {
      const c = 198 + h * 42;
      return [c * 0.96, c * 0.99, c * 1.03];
    },
    sampleRoughness(_u, _v, h, n) {
      return 0.19 + (1 - h) * 0.16 + (n - 0.5) * 0.04;
    },
  });
}

/**
 * Meja kayu ebonized gelap bertekstur papan (dark charred/stained oak) yang menjaga
 * atmosfer biru-gelap Bab 6 (#0A1226) namun jelas terbaca sebagai meja kayu nyata
 * dengan serat pori, sambungan antar-papan, dan kilau pernis satin tipis.
 */
export function makeDarkWoodTablePbrSet(size = 384): PlateFoodPbrMaps {
  const plankCount = 5;
  const sampleWood = (u: number, v: number) => {
    const pv = v * plankCount;
    const plankIdx = Math.floor(pv);
    const localV = pv - plankIdx;
    // Garis sambungan tipis antar-papan kayu
    const edgeDist = Math.min(localV, 1 - localV);
    const seam = 1 - THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.022);
    const offsetU = ((plankIdx * 0.37) % 1) + u;
    // Serat kayu memanjang sejajar sumbu papan (u) dengan lingkar tahunan halus
    const ringCoord =
      localV * 14 +
      Math.sin(offsetU * Math.PI * 3.5 + plankIdx * 1.7) * 1.1 +
      Math.sin(offsetU * Math.PI * 9.0 + localV * 5.0) * 0.25;
    const grain = 0.5 + 0.5 * Math.sin(ringCoord * Math.PI);
    const finePore = 0.5 + 0.5 * Math.sin(offsetU * Math.PI * 48 + localV * Math.PI * 90);
    const plankTone = ((plankIdx * 17 + 5) % 7) / 7 - 0.5;
    return { seam, grain, finePore, plankTone };
  };

  return buildFoodPbr({
    key: "plate-dark-wood-table",
    size,
    seed: 4409,
    normalStrength: 3.4,
    repeatX: 3,
    repeatY: 3,
    sampleHeight(u, v, n) {
      const { seam, grain, finePore } = sampleWood(u, v);
      const poreDip = n < 0.09 ? -0.14 : (n - 0.5) * 0.06;
      return 0.54 + grain * 0.16 + finePore * 0.06 + poreDip - seam * 0.42;
    },
    sampleAlbedo(u, v, h, n) {
      const { seam, grain, plankTone } = sampleWood(u, v);
      // Kayu ek gelap dingin (charcoal-walnut) selaras palet B6 (#0A1226..#222E40)
      const base =
        (0.76 + grain * 0.28 + plankTone * 0.14 + (h - 0.5) * 0.2 + (n - 0.5) * 0.06) *
        (1 - seam * 0.65);
      return [42 * base, 48 * base, 60 * base];
    },
    sampleRoughness(u, v, h, n) {
      const { seam, grain } = sampleWood(u, v);
      // Pernis satin: punggung serat sedikit lebih halus (0.46), pori & sambungan lebih kasar (0.86)
      return 0.46 + (1 - grain) * 0.18 + (1 - h) * 0.14 + seam * 0.24 + (n - 0.5) * 0.04;
    },
  });
}
