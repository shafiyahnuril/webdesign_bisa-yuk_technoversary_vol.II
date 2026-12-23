// Utilitas tekstur PBR prosedural untuk paket realisme (tempat sampah B7, rak toko B10).
// Semua peta dibuat sebagai DataTexture deterministik (tanpa berkas gambar eksternal).
import * as THREE from "three";
import { createRng } from "../util/rng";

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export interface FbmOptions {
  readonly width: number;
  readonly height: number;
  /** Jumlah sel lattice awal sepanjang U dan V (harus bilangan bulat ≥ 1). */
  readonly periodX: number;
  readonly periodY: number;
  readonly octaves?: number;
  readonly gain?: number;
  readonly seed: number;
}

/**
 * Medan fbm periodik (tileable) 0..1. Nilai row 0 = v 0 (bawah) untuk DataTexture.
 * Periodisitas dijamin oleh lattice yang di-wrap pada kedua sumbu.
 */
export function fbmField(options: FbmOptions): Float32Array {
  const { width, height, periodX, periodY, octaves = 4, gain = 0.5, seed } = options;
  const out = new Float32Array(width * height);
  const rng = createRng(seed);
  let amplitude = 1;
  let norm = 0;

  for (let o = 0; o < octaves; o++) {
    const px = Math.max(1, periodX * (1 << o));
    const py = Math.max(1, periodY * (1 << o));
    const lattice = new Float32Array(px * py);
    for (let i = 0; i < lattice.length; i++) lattice[i] = rng();

    for (let y = 0; y < height; y++) {
      const fy = (y / height) * py;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const wy = ty * ty * (3 - 2 * ty);
      const y0i = ((y0 % py) + py) % py;
      const y1i = (y0i + 1) % py;
      const rowA = y0i * px;
      const rowB = y1i * px;
      for (let x = 0; x < width; x++) {
        const fx = (x / width) * px;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const wx = tx * tx * (3 - 2 * tx);
        const x0i = ((x0 % px) + px) % px;
        const x1i = (x0i + 1) % px;
        const a = lattice[rowA + x0i]!;
        const b = lattice[rowA + x1i]!;
        const c = lattice[rowB + x0i]!;
        const d = lattice[rowB + x1i]!;
        const top = a + (b - a) * wx;
        const bottom = c + (d - c) * wx;
        out[y * width + x]! += (top + (bottom - top) * wy) * amplitude;
      }
    }
    norm += amplitude;
    amplitude *= gain;
  }

  const inv = 1 / norm;
  for (let i = 0; i < out.length; i++) out[i]! *= inv;
  return out;
}

/** Konversi medan tinggi (0..1) menjadi normal map tangent-space RGBA. */
export function normalBytes(
  source: Float32Array,
  width: number,
  height: number,
  strength: number,
  wrapX = true,
  wrapY = true,
): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const ym = wrapY ? (y - 1 + height) % height : Math.max(0, y - 1);
    const yp = wrapY ? (y + 1) % height : Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const xm = wrapX ? (x - 1 + width) % width : Math.max(0, x - 1);
      const xp = wrapX ? (x + 1) % width : Math.min(width - 1, x + 1);
      const dx = (source[y * width + xp]! - source[y * width + xm]!) * strength;
      const dy = (source[yp * width + x]! - source[ym * width + x]!) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * width + x) * 4;
      out[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Tulis skalar 0..1 (mis. kekasaran) ke kanal RGB merata; alpha opsional. */
export function scalarBytes(
  field: Float32Array,
  width: number,
  height: number,
  toValue: (value: number, x: number, y: number) => number,
  alpha?: (x: number, y: number) => number,
): Uint8Array {
  const out = new Uint8Array(width * height * 4);
  let i = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = Math.round(clamp01(toValue(field[y * width + x]!, x, y)) * 255);
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
      out[i + 3] = alpha ? Math.round(clamp01(alpha(x, y)) * 255) : 255;
      i += 4;
    }
  }
  return out;
}

export interface DataTextureOptions {
  readonly srgb?: boolean;
  readonly repeatX?: number;
  readonly repeatY?: number;
  readonly wrapX?: boolean;
  readonly wrapY?: boolean;
  readonly mipmaps?: boolean;
  readonly anisotropy?: number;
}

export function dataTexture(
  bytes: Uint8Array,
  width: number,
  height: number,
  options: DataTextureOptions = {},
): THREE.DataTexture {
  const texture = new THREE.DataTexture(bytes, width, height, THREE.RGBAFormat);
  texture.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = (options.wrapX ?? true) ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.wrapT = (options.wrapY ?? true) ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  const useMipmaps = options.mipmaps !== false;
  texture.generateMipmaps = useMipmaps;
  texture.minFilter = useMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = options.anisotropy ?? 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Cap goresan/garis lembut pada medan (koordinat piksel). Dipakai untuk baret, retak halus,
 * dan serat kayu. `delta` positif menaikkan medan, negatif menurunkan.
 */
export function stampStroke(
  field: Float32Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  delta: number,
  radius: number,
  wrapX = true,
  wrapY = true,
): void {
  const minX = Math.floor(Math.min(x0, x1) - radius);
  const maxX = Math.ceil(Math.max(x0, x1) + radius);
  const minY = Math.floor(Math.min(y0, y1) - radius);
  const maxY = Math.ceil(Math.max(y0, y1) + radius);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lenSq = Math.max(1e-6, dx * dx + dy * dy);
  const r = Math.max(0.5, radius);

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      if (!wrapX && (px < 0 || px >= width)) continue;
      if (!wrapY && (py < 0 || py >= height)) continue;
      const t = clamp01(((px - x0) * dx + (py - y0) * dy) / lenSq);
      const cx = x0 + dx * t;
      const cy = y0 + dy * t;
      const dist = Math.hypot(px - cx, py - cy);
      if (dist >= r) continue;
      const falloff = Math.pow(1 - dist / r, 1.6);
      const wx = wrapX ? ((px % width) + width) % width : px;
      const wy = wrapY ? ((py % height) + height) % height : py;
      field[wy * width + wx]! += delta * falloff;
    }
  }
}

/** Pekatkan medan dengan kernel kotak 3×3 (wrap opsional) untuk menghaluskan tinggi. */
export function blurField(
  field: Float32Array,
  width: number,
  height: number,
  passes = 1,
  wrapX = true,
  wrapY = true,
): Float32Array {
  let src: Float32Array = field;
  let dst: Float32Array = new Float32Array(field.length);
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < height; y++) {
      const ym = wrapY ? (y - 1 + height) % height : Math.max(0, y - 1);
      const yp = wrapY ? (y + 1) % height : Math.min(height - 1, y + 1);
      for (let x = 0; x < width; x++) {
        const xm = wrapX ? (x - 1 + width) % width : Math.max(0, x - 1);
        const xp = wrapX ? (x + 1) % width : Math.min(width - 1, x + 1);
        dst[y * width + x] =
          (src[ym * width + xm]! +
            src[ym * width + x]! * 2 +
            src[ym * width + xp]! +
            src[y * width + xm]! * 2 +
            src[y * width + x]! * 4 +
            src[y * width + xp]! * 2 +
            src[yp * width + xm]! +
            src[yp * width + x]! * 2 +
            src[yp * width + xp]!) /
          16;
      }
    }
    const tmp = src;
    src = dst;
    dst = tmp;
  }
  return src;
}
