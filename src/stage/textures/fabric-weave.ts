import * as THREE from "three";
import { createRng } from "../util/rng";

type Textile = "canvas" | "jersey" | "ripstop" | "fleece";

function fabricTexture(bytes: Uint8Array, width: number, height: number, color: boolean) {
  const map = new THREE.DataTexture(bytes, width, height);
  map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

export function makeWovenTextile(style: Textile, lowDetail: boolean) {
  const index = ["canvas", "jersey", "ripstop", "fleece"].indexOf(style);
  const rng = createRng(1029 + index * 31);
  const size = lowDetail ? 96 : 192;
  const color = new Uint8Array(size * size * 4);
  const relief = new Uint8Array(color.length);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const u = column / size;
      const v = row / size;
      const grain = rng() - 0.5;
      const warp = u * 24;
      const weft = v * 30;
      const warpCell = Math.floor(warp);
      const weftCell = Math.floor(weft);
      const roundedX = Math.sin(Math.PI * (warp - warpCell)) ** 0.7;
      const roundedY = Math.sin(Math.PI * (weft - weftCell)) ** 0.7;
      let height = (warpCell + weftCell) % 2 === 0 ? roundedX : roundedY;
      if (style === "jersey") {
        const loop = Math.cos((weft + 0.3 * Math.cos(warp * 2 * Math.PI)) * 2 * Math.PI);
        height = 0.45 + 0.3 * loop * roundedX + 0.15 * roundedY;
      } else if (style === "ripstop") {
        const grid = Math.max(Math.cos(u * 12 * Math.PI) ** 38, Math.cos(v * 12 * Math.PI) ** 38);
        height = height * 0.42 + grid * 0.45;
      } else if (style === "fleece") {
        const tufts =
          Math.sin(u * 44 * Math.PI + grain * 1.3) * Math.cos(v * 54 * Math.PI + grain * 2);
        height = 0.5 + 0.31 * tufts + 0.19 * grain;
      }
      const slub =
        Math.sin(2 * Math.PI * (6 * u + 0.35 * Math.sin(v * 4 * Math.PI))) *
        Math.cos(v * 4 * Math.PI);
      const pixel = (row * size + column) * 4;
      const shade = 213 + 29 * height + slub * 7 + 13 * grain;
      color[pixel] = color[pixel + 1] = color[pixel + 2] = shade;
      color[pixel + 3] = relief[pixel + 3] = 255;
      relief[pixel] = 70 + 134 * height + grain * 22;
      relief[pixel + 1] = (style === "ripstop" ? 183 : 223) + 24 * (1 - height);
    }
  }
  const map = fabricTexture(color, size, size, true);
  const grain = lowDetail ? null : fabricTexture(relief, size, size, false);
  for (const texture of [map, grain]) {
    if (!texture) continue;
    texture.name = `Textile ${style}`;
    texture.repeat.set(style === "jersey" ? 5 : 4, style === "ripstop" ? 3 : 4);
  }
  return {
    map,
    grain,
    dispose() {
      map.dispose();
      grain?.dispose();
    },
  };
}

export function makeNotionsMap(kind: "zipper" | "stitch"): THREE.DataTexture {
  const width = 48;
  const height = 256;
  const random = createRng(504);
  const bytes = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const distance = Math.abs((column + 0.5) / width - 0.5);
      const y = row / height;
      const tooth = (y * 32 + (column > width / 2 ? 0.5 : 0)) % 1;
      const thread = Math.abs(distance - 0.35) < 0.026 && (y * 20) % 1 < 0.55;
      const metal = kind === "zipper" && distance < 0.14 && tooth < 0.74;
      const tone = metal ? 151 + 54 * (1 - tooth) : thread ? 184 : 72 + 20 * (1 - distance);
      const pixel = (row * width + column) * 4;
      bytes[pixel] = tone + random() * 8;
      bytes[pixel + 1] = tone + 13;
      bytes[pixel + 2] = tone + 20;
      bytes[pixel + 3] = 255;
    }
  }
  const map = fabricTexture(bytes, width, height, true);
  map.name = kind;
  return map;
}
