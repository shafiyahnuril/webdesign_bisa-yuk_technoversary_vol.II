import * as THREE from "three";
import { createRng } from "../util/rng";

export function makeMachineWear(size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const random = createRng(2763);
  const streaks = Array.from({ length: size }, () => random());
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const edge = Math.min(col, row, size - 1 - col, size - 1 - row) / size;
      const chip = edge < 0.045 && random() > 0.8 + edge * 2;
      const streak = streaks[col]! > 0.87 ? 0.91 : 1;
      const tone = chip ? 250 : (195 + random() * 23) * streak;
      const offset = (row * size + col) * 4;
      data.set([tone * (chip ? 0.99 : 0.92), tone * 0.97, tone, 255], offset);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
