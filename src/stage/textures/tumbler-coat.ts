import * as THREE from "three";
import { createRng } from "../util/rng";

export function makeTumblerCoat(size = 256): THREE.DataTexture {
  const random = createRng(1227);
  const bytes = new Uint8Array(size * size * 4);
  const scratches = Array.from({ length: 15 }, () => ({
    u: random(),
    v: 0.05 + random() * 0.9,
    length: 0.017 + random() * 0.027,
    lean: random() - 0.5,
  }));
  for (let row = 0; row < size; row++) {
    const v = row / size;
    for (let column = 0; column < size; column++) {
      const u = column / size;
      const grain = 0.61 + 0.16 * random();
      const spray = 0.03 * Math.sin(u * 14 * Math.PI + Math.sin(v * 33)) * Math.cos(v * 16);
      let scrape = 0;
      for (const scratch of scratches) {
        const along = (v - scratch.v) / scratch.length;
        if (Math.abs(along) >= 1) continue;
        const distance = Math.abs(u - scratch.u - along * scratch.lean * 0.025);
        scrape += Math.max(0, 1 - distance * size) * (1 - along * along);
      }
      const pixel = (row * size + column) * 4;
      bytes[pixel] = (grain + spray - scrape * 0.12) * 255;
      bytes[pixel + 1] = (0.89 + spray + (grain - 0.69) * 0.31 - scrape * 0.13) * 255;
      bytes[pixel + 2] = 0;
      bytes[pixel + 3] = 255;
    }
  }
  const map = new THREE.DataTexture(bytes, size, size);
  map.name = "Stippled powder coat";
  map.wrapS = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
