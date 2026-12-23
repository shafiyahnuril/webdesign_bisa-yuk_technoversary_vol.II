import * as THREE from "three";
import { box, mergeParts, strut } from "./realism-geometry";

function fasteners(xs: number[], ys: number[], z: number): THREE.BufferGeometry[] {
  return xs.flatMap((x) =>
    ys.map((y) =>
      new THREE.CylinderGeometry(0.046, 0.046, 0.036, 6).rotateX(Math.PI / 2).translate(x, y, z),
    ),
  );
}

function flange(
  radius: number,
  length: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius, length, 12)
    .rotateZ(Math.PI / 2)
    .translate(x, y, z);
}

export function buildShredderFrame(): THREE.BufferGeometry {
  const parts = [
    box(2.65, 0.19, 1.79, 0, 0.12, 0),
    box(2.65, 0.16, 1.79, 0, 1.87, 0),
    box(2.53, 1.5, 0.12, 0, 1.02, -0.82),
    box(2.62, 0.12, 0.12, 0, 0.57, 0.9),
    box(2.62, 0.12, 0.12, 0, 1.76, 0.9),
    ...fasteners([-1.16, -0.83, 0.83, 1.16], [0.58, 1.76], 0.977),
  ];
  for (const x of [-1.23, 1.23]) {
    parts.push(box(0.21, 1.6, 1.72, x, 1.05, 0));
    parts.push(box(0.4, 0.1, 0.36, x, 0.054, 0.78));
  }
  parts.push(flange(0.3, 0.64, 1.53, 1.2, 0));
  for (const x of [1.3, 1.52, 1.71]) parts.push(flange(0.337, 0.045, x, 1.2, 0));
  return mergeParts(parts);
}

export function buildCutterShaft(compact: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(0.144, 0.144, 1.45, 10).rotateX(Math.PI / 2),
  ];
  const discs = compact ? 4 : 7;
  for (let index = 0; index < discs; index++) {
    const z = (index / (discs - 1) - 0.5) * 1.13;
    const ring = new THREE.CylinderGeometry(0.23, 0.23, 0.092, 10)
      .rotateX(Math.PI / 2)
      .translate(0, 0, z);
    parts.push(ring);
    for (let tooth = 0; tooth < 5; tooth++) {
      const angle = (tooth / 5) * Math.PI * 2 + index * 0.56;
      parts.push(box(0.17, 0.12, 0.096, 0.245, 0, z).rotateZ(angle));
    }
  }
  return mergeParts(parts);
}

export function buildTankHardware(compact: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const z of [-1.0, 1.0]) {
    parts.push(box(3.38, 0.12, 0.19, 0, 1.42, z));
    parts.push(box(3.38, 0.12, 0.19, 0, 0.14, z));
    for (const x of [-1.55, -0.55, 0.55, 1.55]) {
      parts.push(box(0.108, 1.42, 0.1, x, 0.76, z));
    }
  }
  for (const x of [-1.55, 1.55]) parts.push(box(0.16, 0.13, 2.04, x, 1.42, 0));
  const pipe = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.6, 0.37, 0.57),
    new THREE.Vector3(1.96, 0.39, 0.57),
    new THREE.Vector3(2.08, 0.58, 0.57),
    new THREE.Vector3(2.08, 1.47, 0.57),
    new THREE.Vector3(1.86, 1.67, 0.57),
    new THREE.Vector3(1.36, 1.67, 0.57),
    new THREE.Vector3(1.19, 1.49, 0.57),
  ]);
  parts.push(new THREE.TubeGeometry(pipe, compact ? 9 : 18, 0.075, compact ? 6 : 8));
  parts.push(flange(0.145, 0.14, 1.73, 0.39, 0.57));
  parts.push(new THREE.CylinderGeometry(0.115, 0.115, 0.12, 8).translate(2.08, 1.01, 0.57));
  if (!compact) parts.push(...fasteners([-1.55, -0.55, 0.55, 1.55], [0.17, 1.4], 1.086));
  return mergeParts(parts);
}

export function buildFurnaceFallback(): THREE.BufferGeometry {
  return mergeParts([
    box(3, 2.4, 1.61, 0, 1.2, -0.195),
    box(0.96, 2.4, 0.39, -1.02, 1.2, 0.805),
    box(0.96, 2.4, 0.39, 1.02, 1.2, 0.805),
    box(1.08, 0.78, 0.39, 0, 0.39, 0.805),
    box(1.08, 0.88, 0.39, 0, 1.96, 0.805),
  ]);
}

export function buildFurnaceHardware(): THREE.BufferGeometry {
  const parts = [
    box(1.4, 0.11, 0.12, 0, 1.59, 1.02),
    box(1.4, 0.11, 0.12, 0, 0.71, 1.02),
    box(0.13, 0.86, 0.12, -0.63, 1.15, 1.02),
    box(0.13, 0.86, 0.12, 0.63, 1.15, 1.02),
    box(3.15, 0.18, 2.11, 0, 0.11, 0),
    box(0.42, 0.64, 0.1, -1.11, 1.47, 1.02),
    box(0.18, 0.11, 0.16, -1.11, 1.63, 1.1),
    ...fasteners([-0.59, 0.59], [0.72, 1.59], 1.105),
    flange(0.28, 1.38, 1.95, 1.05, 0),
  ];
  for (const x of [1.53, 1.77, 2.22, 2.53]) parts.push(flange(0.37, 0.09, x, 1.05, 0));
  for (let index = 0; index < 5; index++)
    parts.push(box(0.33, 0.027, 0.067, 1.12, 1.84 - index * 0.075, 1.012));
  return mergeParts(parts);
}

export function buildSpinneretSupport(): THREE.BufferGeometry {
  const parts = [box(0.91, 0.31, 0.84, -1.8, 2.03, 0)];
  parts.push(box(0.76, 0.085, 0.7, -1.8, 1.832, 0));
  parts.push(box(0.47, 0.22, 0.53, -1.8, 2.29, 0));
  parts.push(box(2.44, 0.15, 1.64, 1.2, 0.72, 0));
  for (const z of [-0.68, 0.68]) {
    for (const x of [0.12, 2.28]) parts.push(box(0.125, 0.71, 0.125, x, 0.36, z));
    parts.push(strut([0.12, 0.13, z], [1.04, 0.66, z], 0.08));
    parts.push(strut([2.28, 0.13, z], [1.36, 0.66, z], 0.08));
  }
  for (const z of [-0.25, 0, 0.25]) {
    for (const x of [-2.06, -1.8, -1.54]) {
      parts.push(new THREE.CylinderGeometry(0.065, 0.058, 0.085, 6).translate(x, 1.754, z));
    }
  }
  parts.push(box(0.18, 2.22, 0.16, -2.17, 1.12, -0.46));
  parts.push(box(0.14, 1.1, 0.13, -0.71, 0.55, -0.64));
  parts.push(box(0.14, 1.1, 0.13, -0.71, 0.55, 0.64));
  return mergeParts(parts);
}
