// Tekstur dinding plester beton B7 (latar belakang plaza di belakang tempat sampah).
// Albumen abu netral (diwarnai material.color), alfa memudar ke atas agar menyatu dengan latar bab.
import type * as THREE from "three";
import {
  clamp,
  clamp01,
  dataTexture,
  fbmField,
  normalBytes,
  smoothstep,
} from "../objects/realism-pbr";

export interface WallSet {
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  dispose(): void;
}

function wrapDelta(d: number): number {
  return d - Math.round(d);
}

export function makeWallSet(size = 512): WallSet {
  const width = size;
  const heightPx = size;
  const seed = 1317;
  const macro = fbmField({
    width,
    height: heightPx,
    periodX: 2,
    periodY: 2,
    octaves: 3,
    seed: seed + 1,
  });
  const mid = fbmField({
    width,
    height: heightPx,
    periodX: 6,
    periodY: 4,
    octaves: 3,
    seed: seed + 2,
  });
  const fine = fbmField({
    width,
    height: heightPx,
    periodX: 96,
    periodY: 96,
    octaves: 2,
    seed: seed + 3,
  });
  // Guratan vertikal (periode X tinggi, Y rendah) untuk tetesan air yang mengering.
  const streak = fbmField({
    width,
    height: heightPx,
    periodX: 28,
    periodY: 1,
    octaves: 2,
    seed: seed + 4,
  });
  const stain = fbmField({
    width,
    height: heightPx,
    periodX: 5,
    periodY: 3,
    octaves: 2,
    seed: seed + 5,
  });

  const albedo = new Uint8Array(width * heightPx * 4);
  const height = new Float32Array(width * heightPx);
  const rough = new Float32Array(width * heightPx);

  for (let y = 0; y < heightPx; y++) {
    const v = (y + 0.5) / heightPx;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const idx = y * width + x;
      const m = macro[idx]!;
      const md = mid[idx]!;
      const f = fine[idx]!;
      const st = streak[idx]!;
      const sn = stain[idx]!;

      // Nat panel vertikal tiap setengah lebar tekstur (2,5 unit dunia) dan sambungan horizontal rendah.
      const du = Math.abs(wrapDelta(u - 0.5)) * width;
      const seamV = Math.exp(-Math.pow(du / 1.35, 2));
      const seamH = Math.exp(-Math.pow((v - 0.14) / 0.0035, 2));
      const seam = clamp01(seamV * 0.42 + seamH * 0.3);

      // Kotoran tipis di kaki dinding + percikan lumpur rendah.
      const baseBand = 1 - smoothstep(0.0, 0.065, v);
      const grime = clamp01(
        baseBand * (0.35 + 0.65 * smoothstep(0.25, 0.8, md)) * 0.46 + seam * 0.1,
      );
      // Tetesan air dari atas yang mengering di tengah dinding.
      const streakMask =
        smoothstep(0.6, 0.84, st) *
        smoothstep(0.06, 0.22, v) *
        (1 - smoothstep(0.36, 0.58, v)) *
        0.42;
      const dampStain = smoothstep(0.54, 0.8, sn) * smoothstep(0.08, 0.3, v) * 0.1;

      let lum = 206 + (m - 0.5) * 16 + (md - 0.5) * 10 + (f - 0.5) * 8;
      lum -= dampStain * 60;
      lum -= streakMask * 36;
      lum -= grime * 58;
      lum -= seam * 18;
      // Sedikit kotoran kuning-abu (tetap netral karena material mewarnai).
      lum = clamp(lum, 0, 255);

      const o = idx * 4;
      albedo[o] = Math.round(lum * 0.985);
      albedo[o + 1] = Math.round(lum);
      albedo[o + 2] = Math.round(clamp(lum * 1.015, 0, 255));
      // Alfa memudar ke atas agar tepi atas dinding menyatu dengan latar CSS bab.
      const fade = 1 - smoothstep(0.27, 0.44, v);
      albedo[o + 3] = Math.round(clamp01(fade) * 255);

      let h = (m - 0.5) * 0.12 + (md - 0.5) * 0.16 + (f - 0.5) * 0.11;
      h -= seam * 0.28 + streakMask * 0.04;
      // Pori-pori halus plester.
      if (f < 0.24) h -= (0.24 - f) * 0.45;
      height[idx] = h;

      rough[idx] = clamp(
        0.87 +
          (m - 0.5) * 0.08 +
          (f - 0.5) * 0.1 -
          streakMask * 0.16 -
          dampStain * 0.18 +
          seam * 0.06,
        0.55,
        0.97,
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

  const map = dataTexture(albedo, width, heightPx, { srgb: true, wrapY: false });
  const normalMap = dataTexture(
    normalBytes(height, width, heightPx, 2.4, true, false),
    width,
    heightPx,
    {
      wrapY: false,
    },
  );
  const roughnessMap = dataTexture(roughBytes, width, heightPx, { wrapY: false });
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
