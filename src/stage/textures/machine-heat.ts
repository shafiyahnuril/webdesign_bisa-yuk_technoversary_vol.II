import * as THREE from "three";
import { createRng } from "../util/rng";

export function makeFurnaceHeat(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const random = createRng(197);
  for (let row = 0; row < size; row++) {
    const y = row / (size - 1);
    for (let col = 0; col < size; col++) {
      const x = (col / (size - 1)) * 2 - 1;
      const glow = Math.max(0, 1 - x * x) * Math.sin(Math.PI * y);
      const element = Math.exp(-Math.pow((y - 0.26 - Math.sin(x * 9) * 0.028) * 22, 2));
      const shade = 26 + glow * (89 + 118 * element) + random() * 19;
      data.set([shade, shade * 0.89, shade * 0.69, 255], (row * size + col) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
