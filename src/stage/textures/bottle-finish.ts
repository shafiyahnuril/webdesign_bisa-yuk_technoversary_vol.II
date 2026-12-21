import * as THREE from "three";
import { createRng } from "../util/rng";

function texture(bytes: Uint8Array, width: number, height: number, name: string, color = false) {
  const map = new THREE.DataTexture(
    bytes,
    width,
    height,
    color ? THREE.RGBAFormat : THREE.RedFormat,
  );
  map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  map.name = name;
  map.wrapS = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function makeBottleSleeve(): THREE.DataTexture {
  const width = 512;
  const height = 128;
  const bytes = new Uint8Array(width * height * 4);
  const rng = createRng(1762);
  for (let row = 0; row < height; row++) {
    const v = row / (height - 1);
    for (let column = 0; column < width; column++) {
      const u = column / width;
      const wave = 0.069 * Math.sin(u * Math.PI * 4 - 0.65) + 0.021 * Math.sin(u * Math.PI * 8);
      const edge = Math.min(v, 1 - v);
      const shade =
        0.93 +
        0.055 * rng() -
        0.15 * Math.exp(-column / 2.4) +
        0.02 * Math.sin(u * 220 + v * 3) * Math.exp(-edge * 12);
      const blueBand = v < 0.27 + wave && v > 0.032;
      const ink = edge < 0.035 ? [113, 159, 200] : blueBand ? [47, 103, 158] : [213, 231, 241];
      const abrasion =
        (edge < 0.045 || blueBand) && rng() > (edge < 0.045 ? 0.975 : 0.997) ? 22 : 0;
      const pixel = 4 * (row * width + column);
      for (let channel = 0; channel < 3; channel++) {
        bytes[pixel + channel] = Math.min(255, ink[channel]! * shade + abrasion);
      }
      bytes[pixel + 3] = 255;
    }
  }
  return texture(bytes, width, height, "PET sleeve print", true);
}

export function makePetMicroRelief(size = 512): THREE.DataTexture {
  const rng = createRng(8539);
  const bump = new Float32Array(size * size);
  for (let row = 0; row < size; row++) {
    const v = row / (size - 1);
    for (let column = 0; column < size; column++) {
      const u = column / size;
      const seam = Math.exp(-((Math.sin(u * Math.PI * 2) * 96) ** 2));
      const shoulder = Math.exp(-(((v - 0.83) * 10) ** 2));
      const neck = THREE.MathUtils.smoothstep(v, 0.958, 0.974);
      const thread = Math.cos(2 * Math.PI * (v * 63 - u));
      bump[row * size + column] =
        0.2 +
        0.18 * seam +
        rng() * 0.012 +
        0.018 * shoulder * Math.sin(v * 446 + 2 * Math.sin(u * 12 * Math.PI)) +
        0.25 * neck * Math.max(0, thread) ** 4;
    }
  }

  function stamp(cx: number, cy: number, rx: number, ry: number, skew: number, strength: number) {
    for (let row = Math.max(0, Math.floor(cy - ry)); row <= Math.min(size - 1, cy + ry); row++) {
      const dy = (row - cy) / ry;
      const shifted = cx + skew * dy;
      for (let column = Math.floor(shifted - rx); column <= shifted + rx; column++) {
        const dx = (column - shifted) / rx;
        const shape = 1 - dx * dx - dy * dy;
        if (shape <= 0) continue;
        const index = row * size + ((column + size) % size);
        bump[index] = Math.min(1, bump[index]! + strength * shape ** 1.6);
      }
    }
  }

  for (let index = 0; index < 170; index++) {
    const radius = (1.6 + 4 * rng() ** 2) * (size / 512);
    stamp(
      rng() * size,
      (0.13 + rng() * 0.76) * size,
      radius,
      radius * (0.8 + 0.56 * rng()),
      1.2 * (rng() - 0.5),
      0.14 + 0.43 * rng(),
    );
  }
  for (let index = 0; index < 63; index++) {
    stamp(
      rng() * size,
      (0.08 + rng() * 0.79) * size,
      1.4,
      3 + 12 * rng(),
      (rng() - 0.5) * 16,
      -0.013 - 0.065 * rng(),
    );
  }
  return texture(
    Uint8Array.from(bump, (value) => 255 * Math.max(0, value)),
    size,
    size,
    "PET mold and droplets",
  );
}
