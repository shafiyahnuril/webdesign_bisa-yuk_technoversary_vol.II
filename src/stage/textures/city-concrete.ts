import * as THREE from "three";
import { createRng } from "../util/rng";

export function makeCityConcrete(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const rng = createRng(607);
  const streak = Array.from({ length: size }, () => rng());
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const block = (col + Math.floor(row / 32) * 29) % 64;
      const seam = row % 32 < 1 || block < 1 ? 24 : 0;
      const runoff = (streak[col]! > 0.83 ? 1 : 0.2) * 25 * (1 - row / size);
      const mineral = 7 * Math.sin(col * 0.24 + row * 0.12) + 12 * rng();
      const shade = 225 - seam - runoff + mineral;
      const offset = (row * size + col) * 4;
      data.set([shade * 0.93, shade * 0.98, shade, 255], offset);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(10, 1);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
