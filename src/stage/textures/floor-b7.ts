// Tekstur lantai ubin beton B7 (jalan/plaza di depan tempat sampah).
// Albumen abu netral (diwarnai material.color sesuai palet bab), alfa memudar di tepi bidang.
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

export interface PavingSet {
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  dispose(): void;
}

const PAVERS = 4;

export function makePavingSet(size = 512): PavingSet {
  const width = size;
  const heightPx = size;
  const seed = 1207;
  const macro = fbmField({
    width,
    height: heightPx,
    periodX: 2,
    periodY: 2,
    octaves: 4,
    seed: seed + 1,
  });
  const mid = fbmField({
    width,
    height: heightPx,
    periodX: 7,
    periodY: 7,
    octaves: 3,
    seed: seed + 2,
  });
  const fine = fbmField({
    width,
    height: heightPx,
    periodX: 40,
    periodY: 20,
    octaves: 2,
    seed: seed + 3,
  });
  const grain = fbmField({
    width,
    height: heightPx,
    periodX: 128,
    periodY: 128,
    octaves: 1,
    seed: seed + 4,
  });

  const cracks = new Float32Array(width * heightPx);
  const rng = createRng(seed + 6);
  for (let c = 0; c < 5; c++) {
    let x = rng() * width;
    let y = rng() * heightPx;
    let ang = rng() * Math.PI;
    const steps = 5 + Math.floor(rng() * 5);
    for (let s = 0; s < steps; s++) {
      const nx = x + Math.cos(ang) * size * 0.04 + (rng() - 0.5) * size * 0.015;
      const ny = y + Math.sin(ang) * size * 0.04 + (rng() - 0.5) * size * 0.015;
      stampStroke(cracks, width, heightPx, x, y, nx, ny, 0.55 + rng() * 0.45, 0.7 + rng() * 0.6);
      x = nx;
      y = ny;
      ang += (rng() - 0.5) * 1.2;
    }
  }

  // Nada tiap paver dan kemiringan halus masing-masing (4×4 paver per tekstur).
  const tone = new Float32Array(PAVERS * PAVERS);
  const tiltX = new Float32Array(PAVERS * PAVERS);
  const tiltZ = new Float32Array(PAVERS * PAVERS);
  for (let i = 0; i < PAVERS * PAVERS; i++) {
    tone[i] = 0.93 + rng() * 0.1;
    tiltX[i] = (rng() - 0.5) * 0.2;
    tiltZ[i] = (rng() - 0.5) * 0.2;
  }

  const albedo = new Uint8Array(width * heightPx * 4);
  const height = new Float32Array(width * heightPx);
  const rough = new Float32Array(width * heightPx);

  for (let y = 0; y < heightPx; y++) {
    const v = (y + 0.5) / heightPx;
    const cv = Math.floor(v * PAVERS);
    const fy = v * PAVERS - cv;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const cu = Math.floor(u * PAVERS);
      const fx = u * PAVERS - cu;
      const idx = y * width + x;
      const cell = (cv % PAVERS) * PAVERS + (cu % PAVERS);

      const edgePx = Math.min(fx, 1 - fx, fy, 1 - fy) * (width / PAVERS);
      const joint = 1 - smoothstep(1.1, 3.4, edgePx);
      const bevel = 1 - smoothstep(2.5, 8, edgePx);
      const m = macro[idx]!;
      const md = mid[idx]!;
      const f = fine[idx]!;
      const g = grain[idx]!;
      const crk = clamp01(cracks[idx]!);

      const damp = smoothstep(0.56, 0.74, m);
      const dry = 1 - smoothstep(0.3, 0.5, m);
      const speck = g > 0.68 ? (g - 0.68) * 34 : g < 0.3 ? -(0.3 - g) * 26 : 0;

      let lum =
        188 * tone[cell]! + (m - 0.5) * 24 + (md - 0.5) * 14 + (f - 0.5) * 10 + speck * 0.85;
      lum *= 1 - damp * 0.24;
      lum += dry * 9;
      lum *= 1 - joint * 0.38;
      lum *= 1 - crk * 0.42;
      // Debu tipis di tepi paver (dekat nat).
      lum += bevel * 0.5 * (1 - joint) * (0.4 + 0.6 * md) * 8;
      lum = clamp(lum, 0, 255);

      const o = idx * 4;
      albedo[o] = Math.round(lum * 0.975);
      albedo[o + 1] = Math.round(lum);
      albedo[o + 2] = Math.round(clamp(lum * 1.02, 0, 255));

      // Alfa pudar radial agar bidang menyatu dengan latar CSS.
      const rx = (u - 0.5) * 2;
      const ry = (v - 0.5) * 2;
      const radius = Math.hypot(rx, ry) / Math.SQRT2;
      albedo[o + 3] = Math.round(clamp01(1 - smoothstep(0.55, 0.95, radius)) * 255);

      let h = (f - 0.5) * 0.2 + (g - 0.5) * 0.1 + (md - 0.5) * 0.13;
      h += (fx - 0.5) * tiltX[cell]! + (fy - 0.5) * tiltZ[cell]!;
      h -= joint * 0.95 + bevel * 0.16 + crk * 0.62;
      height[idx] = h;

      rough[idx] = clamp(
        0.72 +
          (f - 0.5) * 0.14 +
          (g - 0.5) * 0.06 -
          damp * 0.3 +
          dry * 0.14 +
          joint * 0.16 +
          crk * 0.1,
        0.3,
        0.96,
      );
    }
  }

  const roughBytes = new Uint8Array(width * heightPx * 4);
  for (let i = 0; i < rough.length; i++) {
    const v = Math.round(rough[i]! * 255);
    const o = i * 4;
    roughBytes[o] = v;
    roughBytes[o + 1] = v;
    roughBytes[o + 2] = v;
    roughBytes[o + 3] = 255;
  }

  const map = dataTexture(albedo, width, heightPx, { srgb: true });
  const normalMap = dataTexture(normalBytes(height, width, heightPx, 3.0), width, heightPx);
  const roughnessMap = dataTexture(roughBytes, width, heightPx);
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
