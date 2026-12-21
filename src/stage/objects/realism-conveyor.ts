import * as THREE from "three";
import { box, mergeParts, strut, tint } from "./realism-geometry";

export function buildConveyorBelt(length: number, radius: number, width: number, compact: boolean) {
  const count = compact ? 6 : 12;
  const halfRun = length / 2 - radius;
  const perimeter = halfRun * 4 + radius * Math.PI * 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pair = (x: number, y: number, nx: number, ny: number, distance: number) => {
    const index = positions.length / 3;
    positions.push(x, y, -width / 2, x, y, width / 2);
    normals.push(nx, ny, 0, nx, ny, 0);
    uvs.push(distance / perimeter, 0, distance / perimeter, 1);
    if (index > 0) indices.push(index - 2, index - 1, index, index, index - 1, index + 1);
  };
  pair(-halfRun, radius, 0, 1, 0);
  for (const side of [1, -1]) {
    for (let index = 0; index <= count; index++) {
      const turn = (index / count) * Math.PI;
      const nx = side * Math.sin(turn);
      const ny = side * Math.cos(turn);
      const distance = (side === 1 ? halfRun * 2 : halfRun * 4 + radius * Math.PI) + turn * radius;
      pair(side * halfRun + nx * radius, ny * radius, nx, ny, distance);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

export function buildConveyorFrame(length: number, compact: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (part: THREE.BufferGeometry, color: THREE.ColorRepresentation) => {
    tint(part, color);
    parts.push(part);
  };
  for (const z of [-1.28, 1.28]) {
    add(box(length + 0.3, 0.15, 0.13, 0, 0.58, z), "#87a8af");
    add(box(length, 0.09, 0.12, 0, 0.2, z), "#7b909b");
    add(box(length - 0.54, 0.055, 0.05, 0, 0.96, z), "#b4d2d4");
    for (const x of [-7.5, -2.5, 2.5, 7.5]) {
      add(box(0.18, 1.06, 0.22, x, 0.06, z), "#92aeb4");
      add(box(0.42, 0.065, 0.42, x, -0.455, z), "#a1b6bf");
      add(strut([x, -0.32, z], [x + 0.72, 0.52, z], 0.1), "#809aa4");
      add(box(0.075, 0.33, 0.055, x, 0.81, z), "#b4d2d4");
      if (!compact) {
        for (const offset of [-0.13, 0.13]) {
          add(
            new THREE.CylinderGeometry(0.048, 0.048, 0.045, 6).translate(x + offset, -0.4, z),
            "#c4d2d8",
          );
        }
      }
    }
  }
  for (const x of [-7.5, -2.5, 2.5, 7.5]) add(box(0.15, 0.13, 2.6, x, -0.17, 0), "#7895a0");
  return mergeParts(parts);
}

export function buildWashTunnel(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const frame: THREE.BufferGeometry[] = [];
  const glazing: THREE.BufferGeometry[] = [];
  for (const z of [-1.42, 1.42]) {
    for (const x of [1.85, 3.8, 5.75]) frame.push(box(0.105, 2.94, 0.12, x, 2.07, z));
    for (const y of [0.65, 3.52]) frame.push(box(4.02, 0.14, 0.16, 3.8, y, z));
    const panel = new THREE.PlaneGeometry(3.82, 2.72).translate(3.8, 2.08, z);
    glazing.push(panel);
  }
  for (const x of [1.85, 3.8, 5.75]) {
    frame.push(box(0.12, 0.14, 2.86, x, 3.52, 0));
    frame.push(
      new THREE.CylinderGeometry(0.07, 0.07, 2.74, 8).rotateX(Math.PI / 2).translate(x, 3.31, 0),
    );
    for (const z of [-0.85, 0, 0.85]) {
      frame.push(new THREE.CylinderGeometry(0.06, 0.09, 0.18, 6).translate(x, 3.19, z));
    }
  }
  return [mergeParts(frame), mergeParts(glazing)];
}
