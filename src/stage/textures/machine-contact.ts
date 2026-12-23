import * as THREE from "three";

export function makeMachineContact(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const u = Math.abs((col / (size - 1)) * 2 - 1);
      const v = Math.abs((row / (size - 1)) * 2 - 1);
      const falloff = Math.max(0, 1 - u ** 4 - v ** 4);
      const shade = falloff * falloff * 255;
      const offset = (row * size + col) * 4;
      data.set([shade, shade, shade, 255], offset);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
