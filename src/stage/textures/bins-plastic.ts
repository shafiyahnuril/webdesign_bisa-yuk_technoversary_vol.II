// Tekstur PBR prosedural tempat sampah B7: plastik cetak (badan + tutup).
// Warna dasar mengikuti palet bab; variasi, keausan, debu, dan relief dicampur di sini.
import type * as THREE from "three";
import {
  clamp,
  clamp01,
  dataTexture,
  fbmField,
  hexToRgb,
  mix,
  normalBytes,
  smoothstep,
  stampStroke,
  type DataTextureOptions,
} from "../objects/realism-pbr";
import { createRng } from "../util/rng";

export interface BinColorSpec {
  readonly kind: string;
  readonly bodyColor: string;
  readonly lidColor: string;
}

export interface BinPlasticSet {
  readonly bodyNormal: THREE.DataTexture;
  readonly bodyRough: THREE.DataTexture;
  readonly lidNormal: THREE.DataTexture;
  readonly lidRough: THREE.DataTexture;
  readonly bodyMaps: Record<string, THREE.DataTexture>;
  readonly lidMaps: Record<string, THREE.DataTexture>;
  dispose(): void;
}

/** Pusat rusuk horizontal (fraksi tinggi badan) yang sejajar dengan tonjolan geometri. */
const BODY_HEIGHT = 2.4;
const RIB_CENTERS = [0.49 / BODY_HEIGHT, 1.015 / BODY_HEIGHT, 1.575 / BODY_HEIGHT] as const;

function hashKind(kind: string): number {
  let h = 2166136261;
  for (let i = 0; i < kind.length; i++) {
    h ^= kind.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 9973;
}

function wrapDelta(d: number): number {
  return d - Math.round(d);
}

function sdfRoundRect(x: number, z: number, halfX: number, halfZ: number, radius: number): number {
  const qx = Math.abs(x) - (halfX - radius);
  const qz = Math.abs(z) - (halfZ - radius);
  const ox = Math.max(qx, 0);
  const oz = Math.max(qz, 0);
  return Math.hypot(ox, oz) + Math.min(Math.max(qx, qz), 0) - radius;
}

/** Peta kekasaran (kanal hijau = kekasaran) dari medan float. */
function roughnessTexture(
  field: Float32Array,
  width: number,
  height: number,
  options: DataTextureOptions = {},
): THREE.DataTexture {
  const bytes = new Uint8Array(width * height * 4);
  for (let i = 0; i < field.length; i++) {
    const v = Math.round(clamp01(field[i]!) * 255);
    const o = i * 4;
    bytes[o] = v;
    bytes[o + 1] = v;
    bytes[o + 2] = v;
    bytes[o + 3] = 255;
  }
  return dataTexture(bytes, width, height, options);
}

interface BodyMaps {
  albedo: Uint8Array;
  height: Float32Array;
  roughness: Float32Array;
  width: number;
  heightPx: number;
}

function buildBodyTexture(spec: BinColorSpec, size: number): BodyMaps {
  const width = size * 2;
  const heightPx = size;
  const seed = hashKind(spec.kind) * 17 + 101;
  const base = hexToRgb(spec.bodyColor);

  const macro = fbmField({
    width,
    height: heightPx,
    periodX: 3,
    periodY: 2,
    octaves: 3,
    seed: seed + 1,
  });
  const fine = fbmField({
    width,
    height: heightPx,
    periodX: 32,
    periodY: 16,
    octaves: 2,
    seed: seed + 2,
  });
  const patch = fbmField({
    width,
    height: heightPx,
    periodX: 5,
    periodY: 3,
    octaves: 3,
    seed: seed + 3,
  });
  const speck = fbmField({
    width,
    height: heightPx,
    periodX: Math.max(16, size >> 1),
    periodY: Math.max(8, size >> 2),
    octaves: 1,
    seed: seed + 4,
  });

  const height = new Float32Array(width * heightPx);
  const light = new Float32Array(width * heightPx);
  const dark = new Float32Array(width * heightPx);
  const rng = createRng(seed + 5);

  // Baret pemakaian halus dan goresan kecil, terkonsentrasi di bagian bawah-tengah.
  for (let i = 0; i < 18; i++) {
    const cx = rng() * width;
    const cy = heightPx * (0.05 + 0.62 * Math.pow(rng(), 1.35));
    const len = 6 + rng() * size * 0.17;
    const vertical = rng() < 0.18;
    const ang = vertical ? Math.PI / 2 + (rng() - 0.5) * 0.25 : (rng() - 0.5) * 0.55;
    const x1 = cx + Math.cos(ang) * len;
    const y1 = cy + Math.sin(ang) * len;
    const strength = 0.35 + rng() * 0.6;
    if (rng() < 0.62) {
      stampStroke(light, width, heightPx, cx, cy, x1, y1, strength, 0.7 + rng() * 1.3);
      stampStroke(height, width, heightPx, cx, cy, x1, y1, -0.11 * strength, 0.8 + rng() * 0.8);
    } else {
      stampStroke(dark, width, heightPx, cx, cy, x1, y1, strength * 0.85, 0.8 + rng() * 1.5);
      stampStroke(height, width, heightPx, cx, cy, x1, y1, -0.09 * strength, 0.8 + rng() * 0.8);
    }
  }
  // Tetesan air kotor yang mengering tipis di sisi depan.
  for (let i = 0; i < 5; i++) {
    const cx = width * (0.2 + rng() * 0.6);
    const top = heightPx * (0.55 + rng() * 0.25);
    const len = heightPx * (0.12 + rng() * 0.2);
    stampStroke(
      dark,
      width,
      heightPx,
      cx,
      top,
      cx + (rng() - 0.5) * 3,
      top - len,
      0.18 + rng() * 0.2,
      1.2 + rng() * 1.6,
      true,
      false,
    );
  }

  const albedo = new Uint8Array(width * heightPx * 4);
  const roughness = new Float32Array(width * heightPx);

  for (let y = 0; y < heightPx; y++) {
    const v = (y + 0.5) / heightPx;
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const m = macro[idx]!;
      const f = fine[idx]!;
      const p = patch[idx]!;
      const s = speck[idx]!;
      const lit = light[idx]!;
      const drk = dark[idx]!;

      const lum = (m - 0.5) * 15 + (f - 0.5) * 6 + (v - 0.5) * 7;
      // Debu jalanan menumpuk di dasar badan + cipratan halus.
      const band = clamp01((0.17 - v) / 0.17);
      const dustNoise = smoothstep(0.3, 0.78, p);
      let dust = band * (0.3 + 0.7 * dustNoise) * 0.46;
      if (v < 0.24 && s > 0.835) {
        dust += (s - 0.835) * 3.4 * (1 - v / 0.24);
      }
      dust = clamp01(dust);

      let r = base[0] + lum + lit * 30 - drk * 34;
      let g = base[1] + lum + lit * 30 - drk * 32;
      let b = base[2] + lum * 0.85 + lit * 27 - drk * 30;
      r = mix(r, 170, dust * 0.8);
      g = mix(g, 188, dust * 0.8);
      b = mix(b, 184, dust * 0.8);

      // Sedikit kotoran di bibir atas.
      const rim = smoothstep(0.93, 1.0, v) * 0.16;
      r *= 1 - rim;
      g *= 1 - rim;
      b *= 1 - rim;

      const o = idx * 4;
      albedo[o] = clamp(Math.round(r), 0, 255);
      albedo[o + 1] = clamp(Math.round(g), 0, 255);
      albedo[o + 2] = clamp(Math.round(b), 0, 255);
      albedo[o + 3] = 255;

      // Relief: kulit oranye cetakan + rusuk penguat + garis cetak samping.
      let h = (m - 0.5) * 0.1 + (f - 0.5) * 0.075 + (p - 0.5) * 0.06;
      for (const c of RIB_CENTERS) {
        const d = (v - c) / 0.0115;
        h += 0.5 * Math.exp(-0.5 * d * d);
      }
      for (const c of [0.315, 0.54, 0.77]) {
        const d = (v - c) / 0.0055;
        h -= 0.22 * Math.exp(-0.5 * d * d);
      }
      for (const c of [0.25, 0.75]) {
        const du = wrapDelta((x + 0.5) / width - c) / 0.0034;
        h -= 0.42 * Math.exp(-0.5 * du * du);
      }
      height[idx]! += h;

      roughness[idx] = clamp(
        0.5 +
          (m - 0.5) * 0.15 +
          (f - 0.5) * 0.08 +
          dust * 0.34 +
          lit * 0.22 +
          drk * 0.08 -
          smoothstep(0.55, 0.82, p) * 0.08,
        0.2,
        0.94,
      );
    }
  }

  return { albedo, height, roughness, width, heightPx };
}

function buildLidTexture(spec: BinColorSpec, size: number): BodyMaps {
  const width = size * 2;
  const heightPx = size;
  const half = size;
  const seed = hashKind(spec.kind) * 29 + 503;
  const base = hexToRgb(spec.lidColor);

  // periodX genap agar separuh kanan (pita tepi) tileable di sumbu U.
  const macro = fbmField({
    width,
    height: heightPx,
    periodX: 4,
    periodY: 2,
    octaves: 3,
    seed: seed + 1,
  });
  const fine = fbmField({
    width,
    height: heightPx,
    periodX: 32,
    periodY: 16,
    octaves: 2,
    seed: seed + 2,
  });
  const patch = fbmField({
    width,
    height: heightPx,
    periodX: 6,
    periodY: 3,
    octaves: 3,
    seed: seed + 3,
  });

  const height = new Float32Array(width * heightPx);
  const light = new Float32Array(width * heightPx);
  const dark = new Float32Array(width * heightPx);
  const rng = createRng(seed + 4);

  // Goresan pada bidang atas (separuh kiri) dan pita tepi (separuh kanan).
  for (let i = 0; i < 7; i++) {
    const cx = rng() * half;
    const cy = heightPx * (0.12 + 0.76 * rng());
    const len = 6 + rng() * size * 0.14;
    const ang = (rng() - 0.5) * 2.4;
    const x1 = cx + Math.cos(ang) * len;
    const y1 = cy + Math.sin(ang) * len;
    stampStroke(
      light,
      width,
      heightPx,
      cx,
      cy,
      x1,
      y1,
      0.3 + rng() * 0.45,
      0.7 + rng(),
      true,
      false,
    );
    stampStroke(height, width, heightPx, cx, cy, x1, y1, -0.08, 0.9, true, false);
  }
  for (let i = 0; i < 5; i++) {
    const cx = half + rng() * half;
    const cy = heightPx * (0.1 + 0.8 * rng());
    const x1 = cx + (rng() - 0.5) * size * 0.16;
    stampStroke(
      dark,
      width,
      heightPx,
      cx,
      cy,
      x1,
      cy + (rng() - 0.5) * 5,
      0.3 + rng() * 0.4,
      1 + rng() * 1.4,
    );
  }

  const albedo = new Uint8Array(width * heightPx * 4);
  const roughness = new Float32Array(width * heightPx);

  for (let y = 0; y < heightPx; y++) {
    const fy = (y + 0.5) / heightPx;
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const m = macro[idx]!;
      const f = fine[idx]!;
      const p = patch[idx]!;
      const lit = light[idx]!;
      const drk = dark[idx]!;
      const o = idx * 4;

      let r: number;
      let g: number;
      let b: number;
      let h: number;
      let rough: number;
      let dirt: number;

      if (x < half) {
        // --- Bidang atas/bawah tutup: panel tengah sedikit terangkat + alur cetak ---
        const lu = (x + 0.5) / half;
        const wx = (lu - 0.5) * 1.56;
        const wz = (fy - 0.5) * 1.26;
        const sd = sdfRoundRect(wx, wz, 0.78, 0.63, 0.11);
        const groove = Math.exp(-Math.pow((sd + 0.17) / 0.02, 2));
        const panel = 1 - smoothstep(-0.205, -0.18, sd);
        const border = smoothstep(-0.14, -0.03, sd);
        const lum = (m - 0.5) * 10 + (f - 0.5) * 5 + panel * 5 - groove * 14 + lit * 22 - drk * 24;
        r = base[0] + lum;
        g = base[1] + lum;
        b = base[2] + lum * 0.92;
        // Debu halus di alur dan pinggir membulat.
        dirt = clamp01(groove * (0.35 + 0.5 * p) + border * 0.22 * (0.4 + 0.6 * p));
        h = (m - 0.5) * 0.08 + (f - 0.5) * 0.07 + panel * 0.2 - groove * 0.5 + border * -0.12;
        rough = 0.42 + (m - 0.5) * 0.12 + dirt * 0.3 + lit * 0.2 + drk * 0.1 - panel * 0.05;
      } else {
        // --- Pita tepi tutup (mengelilingi keliling): kotor di bibir bawah ---
        const bandLow = clamp01((0.16 - fy) / 0.16);
        const edgeTop = smoothstep(0.82, 1.0, fy);
        const lum = (m - 0.5) * 11 + (f - 0.5) * 5 + edgeTop * 5 + lit * 26 - drk * 28;
        r = base[0] + lum;
        g = base[1] + lum;
        b = base[2] + lum * 0.9;
        dirt = clamp01(bandLow * (0.3 + 0.7 * smoothstep(0.3, 0.78, p)) * 0.48 + edgeTop * 0.1);
        const seam = Math.exp(-Math.pow((fy - 0.52) / 0.012, 2));
        h = (m - 0.5) * 0.09 + (f - 0.5) * 0.075 - seam * 0.3 + edgeTop * -0.14;
        rough = 0.4 + (m - 0.5) * 0.13 + (f - 0.5) * 0.07 + dirt * 0.34 + lit * 0.2 + drk * 0.08;
      }

      r = mix(r, 172, dirt * 0.75);
      g = mix(g, 190, dirt * 0.75);
      b = mix(b, 186, dirt * 0.75);

      albedo[o] = clamp(Math.round(r), 0, 255);
      albedo[o + 1] = clamp(Math.round(g), 0, 255);
      albedo[o + 2] = clamp(Math.round(b), 0, 255);
      albedo[o + 3] = 255;
      height[idx]! += h;
      roughness[idx] = clamp(rough, 0.2, 0.94);
    }
  }

  return { albedo, height, roughness, width, heightPx };
}

export function makeBinPlasticSet(specs: readonly BinColorSpec[], size = 256): BinPlasticSet {
  const width = size * 2;
  const heightPx = size;
  const bodyMaps: Record<string, THREE.DataTexture> = {};
  const lidMaps: Record<string, THREE.DataTexture> = {};
  const textures: THREE.DataTexture[] = [];

  let bodyNormal: THREE.DataTexture | null = null;
  let bodyRough: THREE.DataTexture | null = null;
  let lidNormal: THREE.DataTexture | null = null;
  let lidRough: THREE.DataTexture | null = null;

  for (const spec of specs) {
    const body = buildBodyTexture(spec, size);
    const lid = buildLidTexture(spec, size);
    const bodyAlbedo = dataTexture(body.albedo, width, heightPx, { srgb: true });
    const lidAlbedo = dataTexture(lid.albedo, width, heightPx, { srgb: true });
    bodyMaps[spec.kind] = bodyAlbedo;
    lidMaps[spec.kind] = lidAlbedo;
    textures.push(bodyAlbedo, lidAlbedo);

    if (!bodyNormal) {
      bodyNormal = dataTexture(normalBytes(body.height, width, heightPx, 4.2), width, heightPx);
      bodyRough = roughnessTexture(body.roughness, width, heightPx);
      bodyNormal.anisotropy = 4;
      textures.push(bodyNormal, bodyRough);
    }
    if (!lidNormal) {
      lidNormal = dataTexture(normalBytes(lid.height, width, heightPx, 3.6), width, heightPx);
      lidRough = roughnessTexture(lid.roughness, width, heightPx);
      textures.push(lidNormal, lidRough);
    }
  }

  if (!bodyNormal || !bodyRough || !lidNormal || !lidRough) {
    throw new Error("Daftar spesifikasi tempat sampah kosong.");
  }

  return {
    bodyNormal,
    bodyRough,
    lidNormal,
    lidRough,
    bodyMaps,
    lidMaps,
    dispose() {
      for (const t of textures) t.dispose();
    },
  };
}
