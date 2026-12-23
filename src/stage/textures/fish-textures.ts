import * as THREE from "three";
import { createRng } from "../util/rng";

export interface FishPbrMaps {
  map: THREE.CanvasTexture | null;
  normalMap: THREE.CanvasTexture | null;
  roughnessMap: THREE.CanvasTexture | null;
  dispose(): void;
}

const heightCache = new Map<string, Float32Array>();
const pixelCache = new Map<string, Uint8ClampedArray>();

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function createCanvasTexture(
  cacheKey: string,
  width: number,
  height: number,
  colorSpace: THREE.ColorSpace,
  seed: number,
  fill: (x: number, y: number, rand: () => number) => [number, number, number, number],
  wrap = true,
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
          const [r, g, b, a] = fill(x, y, rand);
          const idx = (y * width + x) * 4;
          data[idx] = clampByte(r);
          data[idx + 1] = clampByte(g);
          data[idx + 2] = clampByte(b);
          data[idx + 3] = clampByte(a);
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

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tekstur tubuh ikan realistis (u = 0 ekor -> 1 moncong, v = 0 perut -> 1 punggung):
 * sisik sikloid bertumpuk halus, garis gurat sisi (lateral line), celah operkulum (insang),
 * countershading biru-slate punggung -> perak sisi -> putih mutiara perut.
 */
export function makeFishBodyPbrSet(size = 256): FishPbrMaps {
  if (typeof document === "undefined") {
    return { map: null, normalMap: null, roughnessMap: null, dispose() {} };
  }

  const hKey = `fish-body:h:${size}`;
  let heights = heightCache.get(hKey);
  if (!heights) {
    heights = new Float32Array(size * size);
    const rand = createRng(3611);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // Zona kepala (u > 0.72) halus tanpa sisik, dipisahkan celah lengkung insang (operkulum)
        const gillArc = 0.72 - 0.055 * Math.sin(v * Math.PI);
        const gillDist = Math.abs(u - gillArc);
        const gillCrease =
          v > 0.14 && v < 0.84 ? Math.exp(-Math.pow(gillDist / 0.011, 2)) * 0.42 : 0;
        const gillLip =
          v > 0.16 && v < 0.82 ? Math.exp(-Math.pow((u - (gillArc + 0.016)) / 0.014, 2)) * 0.18 : 0;

        const scaleMask = 1 - THREE.MathUtils.smoothstep(u, gillArc - 0.04, gillArc + 0.015);
        // Pola sisik sikloid imbrikasi (berlapis seperti genteng)
        const cols = 34;
        const rows = 18;
        const gu = u * cols;
        const gv = v * rows + (Math.floor(gu) % 2) * 0.5;
        const fu = (gu % 1) - 0.5;
        const fv = (gv % 1) - 0.5;
        const dScale = Math.hypot(fu * 1.15, fv * 1.05);
        const scaleCup = Math.max(0, 1 - dScale * 1.35);
        const scaleRim = Math.exp(-Math.pow((dScale - 0.44) / 0.1, 2)) * 0.25;

        // Gurat sisi halus melengkung dari operkulum ke pangkal ekor
        const latY = 0.56 + 0.06 * Math.sin(u * Math.PI * 1.15);
        const lateralLine = Math.exp(-Math.pow((v - latY) / 0.014, 2)) * 0.12 * scaleMask;

        const n = (rand() - 0.5) * 0.04;
        const h =
          0.5 + (scaleCup * 0.26 + scaleRim) * scaleMask + gillLip - gillCrease - lateralLine + n;
        heights[y * size + x] = Math.max(0, Math.min(1, h));
      }
    }
    heightCache.set(hKey, heights);
  }

  const hAt = (x: number, y: number): number => {
    const cx = Math.max(0, Math.min(size - 1, x));
    const cy = Math.max(0, Math.min(size - 1, y));
    return heights![cy * size + cx]!;
  };

  const map = createCanvasTexture(
    `fish-body:map:${size}`,
    size,
    size,
    THREE.SRGBColorSpace,
    3617,
    (x, y, rand) => {
      const u = x / size;
      const v = y / size;
      const h = hAt(x, y);
      const n = (rand() - 0.5) * 8;

      // Countershading alami: punggung biru-slate gelap (#334B69) -> sisi perak-biru -> perut mutiara
      const dorsal = THREE.MathUtils.smoothstep(v, 0.52, 0.92);
      const belly = 1 - THREE.MathUtils.smoothstep(v, 0.12, 0.48);

      // Pita samar punggung (pelagic bars) dingin tanpa warna hangat
      const bar =
        dorsal *
        (0.5 + 0.5 * Math.sin(u * Math.PI * 18 + Math.sin(v * Math.PI * 5) * 0.6)) *
        (1 - THREE.MathUtils.smoothstep(u, 0.68, 0.76));

      // Celah insang gelap
      const gillArc = 0.72 - 0.055 * Math.sin(v * Math.PI);
      const gillShade =
        v > 0.14 && v < 0.84 ? Math.exp(-Math.pow((u - gillArc) / 0.011, 2)) * 0.58 : 0;

      // Garis gurat sisi berkilau halus
      const latY = 0.56 + 0.06 * Math.sin(u * Math.PI * 1.15);
      const latSheen =
        Math.exp(-Math.pow((v - latY) / 0.018, 2)) *
        (1 - THREE.MathUtils.smoothstep(u, 0.68, 0.73));

      let r = 136 - dorsal * 74 + belly * 76 - bar * 22 + (h - 0.5) * 44 + latSheen * 24 + n;
      let g = 160 - dorsal * 66 + belly * 68 - bar * 20 + (h - 0.5) * 46 + latSheen * 30 + n;
      let b = 188 - dorsal * 56 + belly * 52 - bar * 16 + (h - 0.5) * 48 + latSheen * 34 + n;

      // Gelapkan celah insang menjadi bayangan organik dingin
      r *= 1 - gillShade;
      g *= 1 - gillShade * 0.96;
      b *= 1 - gillShade * 0.9;
      return [r, g, b, 255];
    },
    false,
  );

  const normalMap = createCanvasTexture(
    `fish-body:nrm:${size}`,
    size,
    size,
    THREE.NoColorSpace,
    3623,
    (x, y) => {
      const strength = 4.6;
      const tl = hAt(x - 1, y - 1);
      const t = hAt(x, y - 1);
      const tr = hAt(x + 1, y - 1);
      const l = hAt(x - 1, y);
      const r = hAt(x + 1, y);
      const bl = hAt(x - 1, y + 1);
      const b = hAt(x, y + 1);
      const br = hAt(x + 1, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * 0.25 * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * 0.25 * strength;
      const len = Math.hypot(dx, dy, 1) || 1;
      return [
        ((-dx / len) * 0.5 + 0.5) * 255,
        ((-dy / len) * 0.5 + 0.5) * 255,
        ((1 / len) * 0.5 + 0.5) * 255,
        255,
      ];
    },
    false,
  );

  const roughnessMap = createCanvasTexture(
    `fish-body:rgh:${size}`,
    size,
    size,
    THREE.NoColorSpace,
    3631,
    (x, y, rand) => {
      const h = hAt(x, y);
      const val = (0.14 + (1 - h) * 0.22 + (rand() - 0.5) * 0.03) * 255;
      return [val, val, val, 255];
    },
    false,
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
 * Tekstur sirip tembus cahaya dengan jari-jari tulang sirip (fin rays) radial halus
 * dan tepi membran yang menipis secara transparan.
 */
export function makeFishFinPbrSet(size = 192): FishPbrMaps {
  if (typeof document === "undefined") {
    return { map: null, normalMap: null, roughnessMap: null, dispose() {} };
  }

  const hKey = `fish-fin:h:${size}`;
  let heights = heightCache.get(hKey);
  if (!heights) {
    heights = new Float32Array(size * size);
    const rand = createRng(3643);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // u = 0 pangkal sirip -> u = 1 ujung tipis; jari-jari tulang sirip memancar sepanjang u
        const rayFreq = 22 + u * 8;
        const ray = Math.pow(0.5 + 0.5 * Math.sin(v * Math.PI * rayFreq), 3.0);
        const crossJoint = 0.08 * Math.sin(u * Math.PI * 16) * ray;
        const baseThick = (1 - u) * 0.28;
        heights[y * size + x] = Math.max(
          0,
          Math.min(
            1,
            0.35 + ray * 0.42 * (1 - u * 0.35) + crossJoint + baseThick + (rand() - 0.5) * 0.04,
          ),
        );
      }
    }
    heightCache.set(hKey, heights);
  }

  const hAt = (x: number, y: number): number => {
    const cx = Math.max(0, Math.min(size - 1, x));
    const cy = Math.max(0, Math.min(size - 1, y));
    return heights![cy * size + cx]!;
  };

  const map = createCanvasTexture(
    `fish-fin:map:${size}`,
    size,
    size,
    THREE.SRGBColorSpace,
    3659,
    (x, y, rand) => {
      const u = x / size;
      const h = hAt(x, y);
      const rayBright = Math.max(0, h - 0.52) * 1.4;
      const tipEdge = THREE.MathUtils.smoothstep(u, 0.72, 1.0);
      const r = 112 + rayBright * 68 - tipEdge * 22 + (rand() - 0.5) * 6;
      const g = 138 + rayBright * 70 - tipEdge * 24 + (rand() - 0.5) * 6;
      const b = 168 + rayBright * 66 - tipEdge * 20 + (rand() - 0.5) * 6;
      // Alpha membran: lebih tebal di pangkal dan di sepanjang jari tulang, tembus cahaya di antara jari
      const alpha = (0.42 + (1 - u) * 0.42 + rayBright * 0.28) * (1 - tipEdge * 0.38);
      return [r, g, b, Math.max(45, Math.min(240, alpha * 255))];
    },
    false,
  );

  const normalMap = createCanvasTexture(
    `fish-fin:nrm:${size}`,
    size,
    size,
    THREE.NoColorSpace,
    3671,
    (x, y) => {
      const strength = 3.2;
      const dx = (hAt(x + 1, y) - hAt(x - 1, y)) * strength;
      const dy = (hAt(x, y + 1) - hAt(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1) || 1;
      return [
        ((-dx / len) * 0.5 + 0.5) * 255,
        ((-dy / len) * 0.5 + 0.5) * 255,
        ((1 / len) * 0.5 + 0.5) * 255,
        255,
      ];
    },
    false,
  );

  return {
    map,
    normalMap,
    roughnessMap: null,
    dispose() {
      map?.dispose();
      normalMap?.dispose();
    },
  };
}

/** Tekstur mata ikan realistis: iris perak-biru metalik bergaris radial + pupil hitam pekat mengilap. */
export function makeFishEyeTexture(size = 128): THREE.CanvasTexture | null {
  return createCanvasTexture(
    `fish-eye:map:${size}`,
    size,
    size,
    THREE.SRGBColorSpace,
    3691,
    (x, y, rand) => {
      const dx = (x / size - 0.5) * 2;
      const dy = (y / size - 0.5) * 2;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);

      // Pupil hitam pekat di tengah
      if (r < 0.46) {
        const edge = THREE.MathUtils.smoothstep(r, 0.38, 0.46);
        return [8 + edge * 22, 12 + edge * 28, 22 + edge * 36, 255];
      }
      // Cincin iris perak-biru dengan guratan radial
      const irisRing = 1 - THREE.MathUtils.smoothstep(r, 0.78, 0.98);
      const striation = 0.5 + 0.5 * Math.sin(a * 24 + r * 8);
      const base = 165 + striation * 42 + (rand() - 0.5) * 10;
      return [
        base * 0.86 * irisRing + 28,
        base * 0.94 * irisRing + 34,
        base * 1.02 * irisRing + 44,
        255,
      ];
    },
    false,
  );
}
