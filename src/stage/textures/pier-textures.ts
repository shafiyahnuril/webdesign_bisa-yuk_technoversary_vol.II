import * as THREE from "three";
import { createRng } from "../util/rng";

export interface PierPbrMaps {
  map: THREE.CanvasTexture | null;
  normalMap: THREE.CanvasTexture | null;
  roughnessMap: THREE.CanvasTexture | null;
  dispose(): void;
}

interface PixelRecipe {
  key: string;
  width: number;
  height: number;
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

function makeWrappedTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function renderBufferToTexture(
  cacheKey: string,
  width: number,
  height: number,
  colorSpace: THREE.ColorSpace,
  repeatX: number,
  repeatY: number,
  seed: number,
  fill: (x: number, y: number, rand: () => number) => [number, number, number],
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  if (typeof ctx.createImageData === "function" && typeof ctx.putImageData === "function") {
    let data = pixelCache.get(cacheKey);
    if (!data) {
      const rand = createRng(seed);
      data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const [r, g, b] = fill(x, y, rand);
          const idx = (y * width + x) * 4;
          data[idx] = clampByte(r);
          data[idx + 1] = clampByte(g);
          data[idx + 2] = clampByte(b);
          data[idx + 3] = 255;
        }
      }
      pixelCache.set(cacheKey, data);
    }
    const img = ctx.createImageData(width, height);
    img.data.set(data);
    ctx.putImageData(img, 0, 0);
  } else {
    const rand = createRng(seed);
    const [r, g, b] = fill(width >> 1, height >> 1, rand);
    ctx.fillStyle = `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`;
    ctx.fillRect(0, 0, width, height);
  }

  return makeWrappedTexture(canvas, colorSpace, repeatX, repeatY);
}

function buildPierPbr(recipe: PixelRecipe): PierPbrMaps {
  const { key, width, height, seed, normalStrength, repeatX, repeatY } = recipe;
  if (typeof document === "undefined") {
    return { map: null, normalMap: null, roughnessMap: null, dispose() {} };
  }

  const hKey = `${key}:h:${width}x${height}`;
  let heights = heightCache.get(hKey);
  if (!heights) {
    const rand = createRng(seed);
    heights = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      const v = y / height;
      for (let x = 0; x < width; x++) {
        const u = x / width;
        heights[y * width + x] = Math.max(0, Math.min(1, recipe.sampleHeight(u, v, rand())));
      }
    }
    heightCache.set(hKey, heights);
  }

  const hAt = (x: number, y: number): number => {
    const wx = ((x % width) + width) % width;
    const wy = ((y % height) + height) % height;
    return heights![wy * width + wx]!;
  };

  const map = renderBufferToTexture(
    `${key}:map:${width}x${height}`,
    width,
    height,
    THREE.SRGBColorSpace,
    repeatX,
    repeatY,
    seed + 11,
    (x, y, rand) => recipe.sampleAlbedo(x / width, y / height, hAt(x, y), rand()),
  );

  const normalMap = renderBufferToTexture(
    `${key}:nrm:${width}x${height}`,
    width,
    height,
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

  const roughnessMap = renderBufferToTexture(
    `${key}:rgh:${width}x${height}`,
    width,
    height,
    THREE.NoColorSpace,
    repeatX,
    repeatY,
    seed + 37,
    (x, y, rand) => {
      const val =
        Math.max(0, Math.min(1, recipe.sampleRoughness(x / width, y / height, hAt(x, y), rand()))) *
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
 * Tekstur papan kayu dermaga pesisir: serat memanjang dengan mata kayu, retak pelapukan,
 * patina garam keperakan di permukaan kering, serta variasi kekasaran alami.
 */
export function makePierDeckPbrSet(size = 256): PierPbrMaps {
  const fiberWave = (u: number, v: number) => {
    const knotDist = Math.hypot((u - 0.36) * 2.6, (v - 0.62) * 0.85);
    const knotPull = Math.exp(-knotDist * knotDist * 14) * 0.45;
    const w =
      u * Math.PI * 38 +
      Math.sin(v * Math.PI * 4) * 1.15 +
      Math.sin(u * Math.PI * 10 + v * Math.PI * 2) * 0.7 +
      knotPull * 5.2;
    return { wave: Math.sin(w), knot: Math.exp(-knotDist * knotDist * 26) };
  };

  return buildPierPbr({
    key: "pier-deck-real",
    width: size,
    height: size,
    seed: 2901,
    normalStrength: 3.4,
    repeatX: 1,
    repeatY: 2,
    sampleHeight(u, v, n) {
      const { wave, knot } = fiberWave(u, v);
      const split = Math.pow(Math.max(0, Math.sin(u * Math.PI * 22 + Math.sin(v * 7) * 0.3)), 28);
      const weatheredGrain = 0.52 + wave * 0.14 - split * 0.24 - knot * 0.14 + (n - 0.5) * 0.08;
      return weatheredGrain;
    },
    sampleAlbedo(u, v, h, n) {
      const { wave, knot } = fiberWave(u, v);
      // Kayu ulin/meranti pesisir keabu-abuan kena garam & angin laut (tetap dingin-netral)
      const bleachPatch = 0.5 + 0.5 * Math.sin(u * Math.PI * 3 + Math.cos(v * Math.PI * 4) * 0.9);
      const grainShade = wave * 11 + (h - 0.5) * 34 + (n - 0.5) * 9 - knot * 26;
      const saltLift = bleachPatch * 16;
      return [
        144 + grainShade + saltLift,
        134 + grainShade + saltLift * 0.98,
        118 + grainShade + saltLift * 0.95,
      ];
    },
    sampleRoughness(_u, _v, h, n) {
      return 0.72 + (1 - h) * 0.2 + (n - 0.5) * 0.06;
    },
  });
}

/**
 * Tekstur tiang pancang kayu laut dengan zonasi pasang-surut autentik:
 * puncak kering keperakan -> kayu lembap gelap -> pita biofilm/alga hijau-zaitun -> dasar terendam.
 */
export function makePierPilePbrSet(width = 192, height = 384): PierPbrMaps {
  const grain = (u: number, v: number) =>
    Math.sin(u * Math.PI * 44 + Math.sin(v * Math.PI * 5) * 0.9 + Math.sin(u * 17) * 1.4);

  // UV CylinderGeometry: v = 0 di dasar (terendam), v = 1 di puncak (kering)
  const wetFactor = (v: number) => 1 - THREE.MathUtils.smoothstep(v, 0.42, 0.64);
  const algaeBand = (u: number, v: number) => {
    const lineJitter = 0.03 * Math.sin(u * Math.PI * 6) + 0.015 * Math.cos(u * Math.PI * 14);
    const center = 0.48 + lineJitter;
    return Math.exp(-Math.pow((v - center) / 0.095, 2));
  };

  return buildPierPbr({
    key: "pier-pile-real",
    width,
    height,
    seed: 2917,
    normalStrength: 3.8,
    repeatX: 1,
    repeatY: 1,
    sampleHeight(u, v, n) {
      const f = grain(u, v);
      const verticalCheck = Math.pow(
        Math.max(0, Math.sin(u * Math.PI * 16 + Math.sin(v * 6) * 0.25)),
        24,
      );
      const algaeCrust = algaeBand(u, v) * (0.06 + n * 0.08);
      return 0.52 + f * 0.13 - verticalCheck * 0.26 + algaeCrust + (n - 0.5) * 0.07;
    },
    sampleAlbedo(u, v, h, n) {
      const f = grain(u, v);
      const wet = wetFactor(v);
      const algae = algaeBand(u, v) * (0.55 + 0.45 * Math.sin(u * Math.PI * 18 + v * 30));
      const saltFrost = THREE.MathUtils.smoothstep(v, 0.6, 0.95) * (0.5 + 0.5 * Math.sin(u * 20));
      const shade = f * 10 + (h - 0.5) * 30 + (n - 0.5) * 9;

      // Atas: kayu kering abu-kecokelatan pudar; bawah: basah gelap + lumut/alga hijau-zaitun laut
      const r = 148 + shade + saltFrost * 14 - wet * 68 - algae * 26;
      const g = 138 + shade + saltFrost * 14 - wet * 58 + algae * 10;
      const b = 122 + shade + saltFrost * 13 - wet * 48 - algae * 24;
      return [r, g, b];
    },
    sampleRoughness(u, v, h, n) {
      const wet = wetFactor(v);
      const algae = algaeBand(u, v);
      // Zona basah jauh lebih mengilap (roughness ~0.34), puncak kering sangat kasar (~0.90)
      return 0.84 + (1 - h) * 0.12 - wet * 0.44 - algae * 0.08 + (n - 0.5) * 0.04;
    },
  });
}

/** Tekstur tali tambat pilin serat manila/rami yang aus terkena air laut. */
export function makePierRopePbrSet(size = 128): PierPbrMaps {
  return buildPierPbr({
    key: "pier-rope-real",
    width: size,
    height: size,
    seed: 2939,
    normalStrength: 4.4,
    repeatX: 10,
    repeatY: 2,
    sampleHeight(u, v, n) {
      const twist = Math.sin((u * 4 + v * 3) * Math.PI * 2);
      const subFiber = Math.sin((u * 16 + v * 12) * Math.PI * 2) * 0.14;
      return 0.5 + twist * 0.28 + subFiber + (n - 0.5) * 0.14;
    },
    sampleAlbedo(_u, _v, h, n) {
      const s = 0.72 + h * 0.42 + (n - 0.5) * 0.08;
      return [142 * s, 132 * s, 108 * s];
    },
    sampleRoughness(_u, _v, h) {
      return 0.84 + (1 - h) * 0.14;
    },
  });
}
