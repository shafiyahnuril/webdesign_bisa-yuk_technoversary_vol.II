// Tekstur dinding toko B10: plester kapur sage yang bersih, memudar ke latar bab di bagian atas.
import type * as THREE from "three";
import {
  clamp,
  clamp01,
  dataTexture,
  fbmField,
  normalBytes,
  smoothstep,
} from "../objects/realism-pbr";

export interface ShopWallSet {
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  dispose(): void;
}

function wrapDelta(d: number): number {
  return d - Math.round(d);
}

export function makeShopWallSet(size = 512): ShopWallSet {
  const width = size;
  const height = size;
  const seed = 2213;
  const macro = fbmField({ width, height, periodX: 2, periodY: 2, octaves: 3, seed: seed + 1 });
  const trowel = fbmField({ width, height, periodX: 5, periodY: 3, octaves: 3, seed: seed + 2 });
  const fine = fbmField({ width, height, periodX: 96, periodY: 96, octaves: 2, seed: seed + 3 });
  // Sapuan vertikal tipis khas plester kapur.
  const wash = fbmField({ width, height, periodX: 20, periodY: 1, octaves: 2, seed: seed + 4 });

  const albedo = new Uint8Array(width * height * 4);
  const heightField = new Float32Array(width * height);
  const rough = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const idx = y * width + x;
      const m = macro[idx]!;
      const tr = trowel[idx]!;
      const fn = fine[idx]!;
      const wa = wash[idx]!;

      // Sambungan panel sangat tipis tiap setengah lebar (3 unit dunia) agar dinding terasa arsitektural.
      const du = Math.abs(wrapDelta(u - 0.5)) * width;
      const seam = Math.exp(-Math.pow(du / 1.15, 2)) * 0.5;

      const washMask = smoothstep(0.58, 0.82, wa) * 0.4;
      const baseBand = 1 - smoothstep(0.0, 0.05, v);
      const grime = baseBand * (0.35 + 0.5 * smoothstep(0.3, 0.78, tr)) * 0.32;

      let lum = 216 + (m - 0.5) * 16 + (tr - 0.5) * 11 + (fn - 0.5) * 6;
      lum -= washMask * 12;
      lum -= seam * 13;
      lum -= grime * 36;
      lum = clamp(lum, 0, 255);

      const o = idx * 4;
      albedo[o] = Math.round(lum * 0.992);
      albedo[o + 1] = Math.round(lum);
      albedo[o + 2] = Math.round(lum * 0.994);
      const fade = 1 - smoothstep(0.17, 0.295, v);
      albedo[o + 3] = Math.round(clamp01(fade) * 255);

      let h = (m - 0.5) * 0.09 + (tr - 0.5) * 0.15 + (fn - 0.5) * 0.1;
      h -= seam * 0.2 + washMask * 0.05;
      if (fn < 0.22) h -= (0.22 - fn) * 0.35;
      heightField[idx] = h;

      rough[idx] = clamp(
        0.86 + (m - 0.5) * 0.08 + (fn - 0.5) * 0.08 - washMask * 0.06 + seam * 0.04,
        0.66,
        0.96,
      );
    }
  }

  const roughBytes = new Uint8Array(width * height * 4);
  for (let i = 0; i < rough.length; i++) {
    const val = Math.round(clamp01(rough[i]!) * 255);
    const o = i * 4;
    roughBytes[o] = val;
    roughBytes[o + 1] = val;
    roughBytes[o + 2] = val;
    roughBytes[o + 3] = 255;
  }

  const map = dataTexture(albedo, width, height, { srgb: true, wrapY: false });
  const normalMap = dataTexture(
    normalBytes(heightField, width, height, 2.0, true, false),
    width,
    height,
    { wrapY: false },
  );
  const roughnessMap = dataTexture(roughBytes, width, height, { wrapY: false });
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
