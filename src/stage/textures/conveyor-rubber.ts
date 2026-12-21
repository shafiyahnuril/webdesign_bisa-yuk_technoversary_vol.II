import * as THREE from "three";
import { createRng } from "../util/rng";

export function makeRubberTread(size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const rng = createRng(831);
  for (let row = 0; row < size; row++) {
    const cross = row / size;
    for (let col = 0; col < size; col++) {
      const groove = ((col / size) * 12 + Math.abs(cross - 0.5) * 3) % 1;
      const shoulder = cross < 0.045 || cross > 0.955;
      const edge = groove < 0.18 ? 40 : groove < 0.25 ? 92 : 72;
      const wear = 7 * Math.sin(cross * Math.PI * 3) + 8 * rng();
      const tone = shoulder ? 39 + wear : edge + wear;
      data.set([tone, tone + 3, tone + 3, 255], (row * size + col) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
