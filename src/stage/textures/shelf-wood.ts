// Tekstur PBR prosedural rak toko B10: kayu dicat sage (plank) + logam gelap (kaki & rangka).
import type * as THREE from "three";
import {
  clamp,
  clamp01,
  dataTexture,
  fbmField,
  normalBytes,
  smoothstep,
  stampStroke,
} from "../objects/realism-pbr";
import { createRng } from "../util/rng";

export interface ShelfWoodSet {
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  dispose(): void;
}

export interface ShelfMetalSet {
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  dispose(): void;
}

function wrapDelta(d: number): number {
  return d - Math.round(d);
}

function roughnessBytes(field: Float32Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  for (let i = 0; i < field.length; i++) {
    const v = Math.round(clamp01(field[i]!) * 255);
    const o = i * 4;
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
    out[o + 3] = 255;
  }
  return out;
}

export function makeShelfWoodSet(size = 512): ShelfWoodSet {
  const width = size * 2;
  const height = size;
  const seed = 1719;

  // Serat memanjang sepanjang U (sumbu panjang rak): periodX rendah, periodY tinggi.
  const fiber = fbmField({
    width,
    height,
    periodX: 2,
    periodY: Math.max(8, size >> 3),
    octaves: 3,
    seed: seed + 1,
  });
  const fineFiber = fbmField({
    width,
    height,
    periodX: 1,
    periodY: Math.max(8, size >> 2),
    octaves: 2,
    seed: seed + 2,
  });
  const wave = fbmField({
    width,
    height,
    periodX: 1,
    periodY: Math.max(4, size >> 6),
    octaves: 2,
    seed: seed + 3,
  });
  const blotch = fbmField({ width, height, periodX: 3, periodY: 4, octaves: 3, seed: seed + 4 });
  const fine = fbmField({ width, height, periodX: 64, periodY: 32, octaves: 2, seed: seed + 5 });

  // Beberapa mata kayu (knot) elips dengan cincin konsentris.
  const knots = [
    { u: 0.27, v: 0.47, rx: 0.03, ry: 0.09, ringFreq: 19 },
    { u: 0.73, v: 0.61, rx: 0.025, ry: 0.075, ringFreq: 22 },
    { u: 0.54, v: 0.36, rx: 0.018, ry: 0.055, ringFreq: 24 },
  ] as const;

  const albedo = new Uint8Array(width * height * 4);
  const heightField = new Float32Array(width * height);
  const rough = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const idx = y * width + x;
      const gv = (fiber[idx]! - 0.5) * 2;
      const fv = (fineFiber[idx]! - 0.5) * 2;
      const wv = (wave[idx]! - 0.5) * 2;
      const bv = (blotch[idx]! - 0.5) * 2;
      const fn = (fine[idx]! - 0.5) * 2;

      // Cincin pertumbuhan bergelombang pelan + garis serat halus.
      const ringPhase = (v * 15 + wv * 4.2 + Math.sin(u * Math.PI * 4) * 0.35) * Math.PI * 2;
      const ringVal = Math.sin(ringPhase);
      // Garis pori gelap memanjang di lembah serat (latewood).
      const grainDark = smoothstep(0.06, 0.5, -gv);
      const grainLight = smoothstep(0.08, 0.55, gv);

      let lum =
        201 + gv * 34 + fv * 15 + ringVal * 8 + bv * 16 + fn * 12 - grainDark * 26 + grainLight * 8;
      lum += smoothstep(0.1, 0.75, bv) * 5;

      let h = gv * 0.16 + fv * 0.12 + ringVal * 0.065 + bv * 0.08;
      h -= grainDark * 0.12;
      let knotDark = 0;
      let knotRing = 0;
      for (const knot of knots) {
        const du = wrapDelta(u - knot.u) / knot.rx;
        const dv = (v - knot.v) / knot.ry;
        const d = Math.hypot(du, dv);
        if (d < 3.2) {
          const fall = Math.exp(-d * d * 0.34);
          const rings = 0.5 + 0.5 * Math.cos(d * knot.ringFreq);
          knotDark += fall * (0.55 + rings * 0.45);
          knotRing += fall * (rings - 0.5);
          h += fall * (0.45 + rings * 0.6);
        }
      }
      lum -= knotDark * 52;
      knotRing *= 8;

      const tone = clamp(lum, 0, 255);
      const o = idx * 4;
      albedo[o] = Math.round(tone * 0.992);
      albedo[o + 1] = Math.round(tone);
      albedo[o + 2] = Math.round(tone * 0.985);
      albedo[o + 3] = 255;

      heightField[idx] = h + knotRing * 0.026;

      rough[idx] = clamp(
        0.58 +
          bv * 0.1 +
          -gv * 0.1 +
          ringVal * 0.03 +
          grainDark * 0.16 +
          knotDark * 0.16 +
          fn * 0.05,
        0.38,
        0.84,
      );
    }
  }

  const map = dataTexture(albedo, width, height, { srgb: true });
  const normalMap = dataTexture(normalBytes(heightField, width, height, 2.1), width, height);
  const roughnessMap = dataTexture(roughnessBytes(rough, width, height), width, height);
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

export function makeShelfMetalSet(size = 256): ShelfMetalSet {
  const width = size;
  const height = size;
  const seed = 1783;
  const base = fbmField({ width, height, periodX: 16, periodY: 16, octaves: 3, seed: seed + 1 });
  const brush = fbmField({ width, height, periodX: 32, periodY: 2, octaves: 2, seed: seed + 2 });
  const scratches = new Float32Array(width * height);
  const rng = createRng(seed + 3);
  for (let i = 0; i < 10; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const len = 5 + rng() * size * 0.24;
    const ang = (rng() - 0.5) * 0.35;
    stampStroke(
      scratches,
      width,
      height,
      x,
      y,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
      0.35 + rng() * 0.45,
      0.7 + rng() * 0.8,
    );
  }

  const heightField = new Float32Array(width * height);
  const rough = new Float32Array(width * height);
  for (let i = 0; i < heightField.length; i++) {
    heightField[i] = (base[i]! - 0.5) * 0.11 + (brush[i]! - 0.5) * 0.14 - scratches[i]! * 0.07;
    rough[i] = clamp(
      0.4 + (base[i]! - 0.5) * 0.16 + (brush[i]! - 0.5) * 0.1 + scratches[i]! * 0.18,
      0.26,
      0.66,
    );
  }

  const normalMap = dataTexture(normalBytes(heightField, width, height, 2.2), width, height);
  const roughnessMap = dataTexture(roughnessBytes(rough, width, height), width, height);
  return {
    normalMap,
    roughnessMap,
    dispose() {
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}
