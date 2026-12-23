// Detail PBR tempat sampah: trim logam gelap, pelat label timbul, dan bayangan kontak gabungan.
import * as THREE from "three";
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

export interface BinDetailMaps {
  readonly trimNormal: THREE.DataTexture;
  readonly trimRough: THREE.DataTexture;
  readonly plateMap: THREE.DataTexture;
  readonly plateNormal: THREE.DataTexture;
  readonly shadowMap: THREE.DataTexture;
  /** Dunia: bidang bayangan (lebar x dalam) dan pusatnya, untuk penempatan mesh. */
  readonly shadowRect: { width: number; depth: number; centerX: number; centerZ: number };
  dispose(): void;
}

function makeTrimMaps(size: number): {
  normal: THREE.DataTexture;
  rough: THREE.DataTexture;
} {
  const fbm = fbmField({
    width: size,
    height: size,
    periodX: 16,
    periodY: 16,
    octaves: 3,
    seed: 811,
  });
  const brush = fbmField({
    width: size,
    height: size,
    periodX: 24,
    periodY: 2,
    octaves: 2,
    seed: 812,
  });
  const scratches = new Float32Array(size * size);
  const rng = createRng(813);
  for (let i = 0; i < 14; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 6 + rng() * size * 0.3;
    const ang = (rng() - 0.5) * 0.6;
    stampStroke(
      scratches,
      size,
      size,
      x,
      y,
      x + Math.cos(ang) * len,
      y + Math.sin(ang) * len,
      0.4 + rng() * 0.5,
      0.8 + rng(),
    );
  }

  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  for (let i = 0; i < height.length; i++) {
    height[i] = (fbm[i]! - 0.5) * 0.14 + (brush[i]! - 0.5) * 0.1 - scratches[i]! * 0.08;
    rough[i] = clamp(
      0.46 + (fbm[i]! - 0.5) * 0.2 + (brush[i]! - 0.5) * 0.12 + scratches[i]! * 0.25,
      0.28,
      0.78,
    );
  }

  const normalBytesData = normalBytes(height, size, size, 2.6);
  const roughBytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < rough.length; i++) {
    const v = Math.round(rough[i]! * 255);
    const o = i * 4;
    roughBytes[o] = v;
    roughBytes[o + 1] = v;
    roughBytes[o + 2] = v;
    roughBytes[o + 3] = 255;
  }
  return {
    normal: dataTexture(normalBytesData, size, size),
    rough: dataTexture(roughBytes, size, size),
  };
}

function makePlateMaps(): { map: THREE.DataTexture; normal: THREE.DataTexture } {
  const width = 128;
  const height = 48;
  const base = [220, 230, 226] as const;
  const noise = fbmField({ width, height, periodX: 10, periodY: 4, octaves: 3, seed: 831 });
  const fine = fbmField({ width, height, periodX: 40, periodY: 14, octaves: 2, seed: 832 });
  const albedo = new Uint8Array(width * height * 4);
  const heightF = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const idx = y * width + x;
      const n = noise[idx]!;
      const f = fine[idx]!;
      // Jarak ke tepi pelat (piksel) untuk bevel timbul.
      const edgePx = Math.min(u * width, (1 - u) * width, v * height, (1 - v) * height);
      const bevel = smoothstep(0, 4.5, edgePx);
      const dirLight = (0.5 - v) * 9 + (0.5 - u) * 6;
      // Kotoran tipis di tepi bawah pelat.
      const grime = (1 - smoothstep(0, 0.22, v)) * (0.25 + 0.4 * n) * 0.35;
      let r = base[0] + (n - 0.5) * 10 + (f - 0.5) * 4 + dirLight - (1 - bevel) * 20;
      let g = base[1] + (n - 0.5) * 9 + (f - 0.5) * 4 + dirLight - (1 - bevel) * 18;
      let b = base[2] + (n - 0.5) * 9 + (f - 0.5) * 4 + dirLight - (1 - bevel) * 18;
      r = r * (1 - grime) + 150 * grime;
      g = g * (1 - grime) + 164 * grime;
      b = b * (1 - grime) + 160 * grime;
      const o = idx * 4;
      albedo[o] = clamp(Math.round(r), 0, 255);
      albedo[o + 1] = clamp(Math.round(g), 0, 255);
      albedo[o + 2] = clamp(Math.round(b), 0, 255);
      albedo[o + 3] = 255;
      heightF[idx] = bevel * 0.75 + (n - 0.5) * 0.12;
    }
  }

  return {
    map: dataTexture(albedo, width, height, { srgb: true, wrapY: false, anisotropy: 2 }),
    normal: dataTexture(normalBytes(heightF, width, height, 1.1, true, false), width, height, {
      wrapY: false,
    }),
  };
}

/** Bayangan kontak gabungan 3 tempat sampah + bayangan lembut ke arah belakang-kanan. */
function makeShadowMap(binXs: readonly number[]): {
  map: THREE.DataTexture;
  rect: { width: number; depth: number; centerX: number; centerZ: number };
} {
  const width = 512;
  const height = 256;
  const rect = { width: 8.8, depth: 3.2, centerX: -0.1, centerZ: 0.05 };
  const grain = fbmField({ width, height, periodX: 8, periodY: 4, octaves: 3, seed: 871 });
  const bytes = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    // DataTexture row 0 = v 0. Setelah plane diputar -90°, v 0 ada di sisi depan (+Z).
    const v = (y + 0.5) / height;
    const worldZ = rect.centerZ + (0.5 - v) * rect.depth;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const worldX = rect.centerX + (u - 0.5) * rect.width;
      let alpha = 0;
      for (const bx of binXs) {
        // Inti kontak tepat di bawah badan.
        const dx0 = (worldX - bx) / 0.86;
        const dz0 = (worldZ - 0.02) / 0.78;
        const core = Math.pow(clamp01(1 - Math.hypot(dx0, dz0)), 1.7) * 0.72;
        // Bayangan terlempar lembut (cahaya dari depan-kiri-atas).
        const dx1 = (worldX - (bx + 0.34)) / 1.14;
        const dz1 = (worldZ + 0.16) / 0.96;
        const cast = Math.pow(clamp01(1 - Math.hypot(dx1, dz1)), 2.1) * 0.36;
        alpha = Math.max(alpha, core + cast);
      }
      const grainK = 0.86 + grain[y * width + x]! * 0.28;
      // Pudar halus di batas bidang agar tidak terlihat tepi kotak.
      const fadeU = Math.min(1, Math.min(u, 1 - u) / 0.06);
      const fadeV = Math.min(1, Math.min(v, 1 - v) / 0.12);
      alpha = clamp01(alpha * grainK) * fadeU * fadeV;
      const o = (y * width + x) * 4;
      bytes[o] = 6;
      bytes[o + 1] = 20;
      bytes[o + 2] = 25;
      bytes[o + 3] = Math.round(alpha * 255);
    }
  }

  return {
    map: dataTexture(bytes, width, height, {
      srgb: true,
      wrapX: false,
      wrapY: false,
      anisotropy: 2,
    }),
    rect,
  };
}

export function makeBinDetailMaps(binXs: readonly number[], size = 256): BinDetailMaps {
  const trim = makeTrimMaps(Math.max(64, size >> 1));
  const plate = makePlateMaps();
  const shadow = makeShadowMap(binXs);
  const list = [trim.normal, trim.rough, plate.map, plate.normal, shadow.map];
  return {
    trimNormal: trim.normal,
    trimRough: trim.rough,
    plateMap: plate.map,
    plateNormal: plate.normal,
    shadowMap: shadow.map,
    shadowRect: shadow.rect,
    dispose() {
      for (const t of list) t.dispose();
    },
  };
}
