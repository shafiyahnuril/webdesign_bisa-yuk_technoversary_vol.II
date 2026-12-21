import * as THREE from "three";
import type { CompareObject } from "./registry";

export type CompareView = "hero" | "detail";

type Point = readonly [number, number, number];

interface CameraFrame {
  position: Point;
  target: Point;
  fov: number;
}

// Koordinat tetap mengikuti aset stage: dermaga di kanan, karang di dasar laut,
// tempat sampah menghadap +Z, dan pangkal tangan di titik asal.
const frames: Record<CompareObject, Record<CompareView, CameraFrame>> = {
  hand: {
    hero: { position: [3.45, 1.92, -6.1], target: [1.28, 0.04, 0], fov: 35 },
    detail: { position: [-1.8, 1.18, -2.9], target: [-0.3, 0.49, 0], fov: 28 },
  },
  pier: {
    hero: { position: [6.3, 3.2, 5.0], target: [2.78, -0.18, -1.85], fov: 34 },
    detail: { position: [4.65, 3.1, 1.2], target: [2.78, 1.25, -1.85], fov: 26 },
  },
  bins: {
    hero: { position: [3.55, 3.1, 6.35], target: [-0.1, 1.29, 0], fov: 31 },
    detail: { position: [1.1, 2.95, 2.7], target: [-0.1, 1.97, 0.52], fov: 33 },
  },
  coral: {
    hero: { position: [6.2, 0.7, 11], target: [-0.1, -3.68, -1.15], fov: 29 },
    detail: { position: [0.4, -2.02, 2.8], target: [-1.35, -3.53, -0.9], fov: 25 },
  },
};

export function createCompareCamera(object: CompareObject, view: CompareView) {
  const { position, target, fov } = frames[object][view];
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 200);
  camera.position.set(...position);
  camera.lookAt(...target);
  return camera;
}
