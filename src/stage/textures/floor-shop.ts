// Tekstur lantai toko B10: beton poles / teraso sage dengan nat tipis dan bercak kilap halus.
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

export interface ShopFloorSet {
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  dispose(): void;
}

const TILES = 2;

export function makeShopFloorSet(size = 512): ShopFloorSet {
  const width = size;
  const height = size;
  const seed = 2011;
  const cloud = fbmField({ width, height, periodX: 3, periodY: 3, octaves: 4, seed: seed + 1 });
  const mid = fbmField({ width, height, periodX: 8, periodY: 8, octaves: 3, seed: seed + 2 });
  const fine = fbmField({ width, height, periodX: 72, periodY: 72, octaves: 2, seed: seed + 3 });
  const agg = fbmField({ width, height, periodX: 144, periodY: 144, octaves: 1, seed: seed + 4 });
  const aggFine = fbmField({
    width,
    height,
    periodX: 220,
    periodY: 220,
    octaves: 1,
    seed: seed + 5,
  });

  // Goresan halus & bekas gesekan ringan (terutama terlihat saat cahaya memantul).
  const scuffLight = new Float32Array(width * height);
  const scuffDark = new Float32Array(width * height);
  const rng = createRng(seed + 6);
  for (let i = 0; i < 10; i++) {
    let x = rng() * width;
    let y = rng() * height;
    let ang = (rng() - 0.5) * 1.2;
    const steps = 3 + Math.floor(rng() * 4);
    const len = size * (0.025 + rng() * 0.04);
    const dark = rng() < 0.45;
    const strength = 0.25 + rng() * 0.35;
    for (let s = 0; s < steps; s++) {
      const nx = x + Math.cos(ang) * len;
      const ny = y + Math.sin(ang) * len;
      stampStroke(
        dark ? scuffDark : scuffLight,
        width,
        height,
        x,
        y,
        nx,
        ny,
        strength,
        0.7 + rng(),
      );
      x = nx;
      y = ny;
      ang += (rng() - 0.5) * 0.3;
    }
  }

  const albedo = new Uint8Array(width * height * 4);
  const heightField = new Float32Array(width * height);
  const rough = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const cv = v * TILES;
    const fy = cv - Math.floor(cv);
    const cellY = Math.floor(cv);
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const cu = u * TILES;
      const fx = cu - Math.floor(cu);
      const cellX = Math.floor(cu);
      const idx = y * width + x;

      // Nat tipis 2x2 lempeng per tile; beri variasi nada antar lempeng.
      const edgePx = Math.min(fx, 1 - fx, fy, 1 - fy) * (width / TILES);
      const joint = 1 - smoothstep(0.55, 1.7, edgePx);
      const bevel = 1 - smoothstep(1.4, 4.5, edgePx);
      const tileTone = 0.975 + 0.025 * (((cellX * 3 + cellY * 5) % 4) / 3);

      const cl = cloud[idx]!;
      const md = mid[idx]!;
      const fn = fine[idx]!;
      const ag = agg[idx]!;
      const af = aggFine[idx]!;
      const sl = scuffLight[idx]!;
      const sd = scuffDark[idx]!;

      const damp = smoothstep(0.56, 0.74, cl);
      const sheen = smoothstep(0.62, 0.84, cl);

      // Agregat teraso halus: serpihan terang dan gelap kecil.
      const chipLight = ag > 0.76 ? (ag - 0.76) * 110 : 0;
      const chipDark = aggFine[idx]! < 0.23 ? (0.23 - aggFine[idx]!) * 130 : 0;
      const chipMid = ag < 0.24 ? (0.24 - ag) * 55 : 0;

      let lum =
        206 * tileTone +
        (cl - 0.5) * 14 +
        (md - 0.5) * 10 +
        (fn - 0.5) * 6 +
        chipLight +
        chipMid -
        chipDark -
        af * 4;
      lum *= 1 - damp * 0.07;
      lum *= 1 - joint * 0.34;
      lum *= 1 - bevel * 0.04;
      lum += sl * 14 - sd * 22;
      lum = clamp(lum, 0, 255);

      const o = idx * 4;
      albedo[o] = Math.round(lum * 0.985);
      albedo[o + 1] = Math.round(lum);
      albedo[o + 2] = Math.round(clamp(lum * 1.005, 0, 255));
      albedo[o + 3] = 255;

      let h = (cl - 0.5) * 0.06 + (fn - 0.5) * 0.14 + (ag - 0.5) * 0.1 + (af - 0.5) * 0.08;
      h -= joint * 0.95 + bevel * 0.14;
      h -= sl * 0.04;
      heightField[idx] = h;

      rough[idx] = clamp(
        0.54 +
          (cl - 0.5) * 0.2 +
          (md - 0.5) * 0.09 -
          sheen * 0.12 -
          damp * 0.08 +
          joint * 0.22 +
          sd * 0.1 -
          sl * 0.06,
        0.3,
        0.82,
      );
    }
  }

  const roughBytes = new Uint8Array(width * height * 4);
  for (let i = 0; i < rough.length; i++) {
    const v = Math.round(clamp01(rough[i]!) * 255);
    const o = i * 4;
    roughBytes[o] = v;
    roughBytes[o + 1] = v;
    roughBytes[o + 2] = v;
    roughBytes[o + 3] = 255;
  }

  const map = dataTexture(albedo, width, height, { srgb: true });
  const normalMap = dataTexture(normalBytes(heightField, width, height, 2.2), width, height);
  const roughnessMap = dataTexture(roughBytes, width, height);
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
