import * as THREE from "three";
import { box, mergeParts, strut, tint } from "./realism-geometry";

type BuildingType = "tower" | "office" | "apartments";

export function buildCityGeometry(type: BuildingType, compact: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const component = (
    geometry: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    atlasCell?: number,
  ) => {
    tint(geometry, color);
    const uv = geometry.getAttribute("uv");
    for (let index = 0; index < uv.count; index++) {
      if (atlasCell === undefined) uv.setXY(index, 0, 0);
      else {
        uv.setXY(
          index,
          ((atlasCell % 8) * 32 + 7 + uv.getX(index) * 18) / 256,
          (Math.floor(atlasCell / 8) * 32 + 6 + uv.getY(index) * 20) / 256,
        );
      }
    }
    parts.push(geometry);
  };

  const tower = type === "tower";
  const apartments = type === "apartments";
  const roofY = tower ? 0.84 : 0.93;
  const frame = apartments ? "#a1b3c7" : "#9dacc2";
  component(box(1, roofY, tower ? 0.96 : 0.88, 0, roofY * 0.5, 0), "#7b899d");
  component(box(1.04, 0.034, 1.02, 0, roofY, 0), frame);
  component(box(tower ? 0.65 : 0.35, 1 - roofY, 0.53, -0.11, (roofY + 1) / 2, -0.14), "#8299ac");
  if (!tower && !compact) {
    const floors = apartments ? 5 : 4;
    const columns = apartments ? 3 : 4;
    for (let floor = 0; floor < floors; floor++) {
      const y = 0.138 + (floor / floors) * 0.72;
      for (let column = 0; column < columns; column++) {
        const x = -0.43 + ((column + 0.5) / columns) * 0.86;
        const pane = new THREE.PlaneGeometry(0.68 / columns, 0.49 / floors).translate(x, y, 0.454);
        component(pane, "#4e647e", 2 + ((floor * 17 + column * 11 + (apartments ? 9 : 0)) % 61));
      }
      component(box(0.98, 0.024, 0.062, 0, y - 0.068, 0.462), frame);
      if (apartments) {
        component(box(0.52, 0.024, 0.21, 0.19, y - 0.064, 0.54), "#a8bccb");
        component(box(0.52, 0.013, 0.024, 0.19, y - 0.015, 0.63), "#869ba9");
        for (const x of [-0.06, 0.18, 0.44]) {
          component(box(0.018, 0.052, 0.018, x, y - 0.042, 0.63), "#849bab");
        }
      }
    }
    for (let column = 0; column <= columns; column++) {
      component(box(0.035, 0.82, 0.066, -0.43 + (column / columns) * 0.86, 0.47, 0.459), frame);
    }
    component(box(0.16, 0.041, 0.12, 0.25, 0.97, 0.18), "#899fae");
    component(box(0.017, 0.1, 0.027, -0.13, 1.044, -0.13), "#a8bdcf");
  }
  return mergeParts(parts);
}

export function buildCityBridge(compact: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation) => {
    tint(geometry, color);
    parts.push(geometry);
  };
  add(box(3.02, 0.42, 26, 0, 1.92, 0), "#bec5ce");
  add(box(2.76, 0.1, 26, 0, 2.15, 0), "#68788c");
  for (const z of [-6.55, 6.55]) {
    add(box(2.65, 2.45, 0.95, 0, 0.57, z), "#a3aebb");
    add(box(2.83, 0.2, 1.08, 0, 1.46, z), "#c6cbd2");
  }
  for (const x of [-1.31, 1.31]) {
    const arch = (z: number) => 1.6 - 0.038 * z * z;
    const steps = compact ? 8 : 16;
    for (let index = 0; index < steps; index++) {
      const z = -6.75 + (13.5 * index) / steps;
      const nextZ = z + 13.5 / steps;
      add(strut([x, arch(z), z], [x, arch(nextZ), nextZ], 0.29, 0.33), "#a2b6c8");
      if (index % 2 === 0 && arch(z) < 1.5) {
        add(box(0.2, 1.74 - arch(z), 0.2, x, (arch(z) + 1.74) * 0.5, z), "#98aabb");
      }
    }
    add(box(0.07, 0.075, 25.8, x, 2.66, 0), "#a2b6c8");
    for (let z = -12.5; z < 13; z += compact ? 2 : 1) {
      add(box(0.056, 0.52, 0.065, x, 2.4, z), "#9cabb8");
    }
  }
  return mergeParts(parts);
}

export function buildFloatingBag(compact: boolean): THREE.BufferGeometry {
  const bag = new THREE.SphereGeometry(0.42, compact ? 8 : 12, compact ? 5 : 7);
  const pos = bag.getAttribute("position");
  for (let index = 0; index < pos.count; index++) {
    const x = pos.getX(index);
    const y = pos.getY(index);
    const z = pos.getZ(index);
    const fold = Math.sin(x * 34 + z * 10) * Math.cos(z * 21) * 0.035;
    pos.setXYZ(index, x * (1 + y * 0.8), y * 0.31 + fold, z * 0.8 - x * 0.13);
  }
  bag.computeVertexNormals();
  const handles = [-0.16, 0.13].map((x) =>
    new THREE.TorusGeometry(0.1, 0.019, 4, 8)
      .scale(1, 0.72, 1)
      .rotateX(-1.06)
      .translate(x, 0.035, -0.32),
  );
  return mergeParts([bag, ...handles]);
}

export function buildFloatingCup(compact: boolean): THREE.BufferGeometry {
  const profile = [
    [0, 0],
    [0.155, 0],
    [0.17, 0.035],
    [0.255, 0.515],
    [0.275, 0.525],
    [0.276, 0.549],
    [0.246, 0.552],
    [0.236, 0.514],
    [0.149, 0.047],
    [0, 0.047],
  ];
  return new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
    compact ? 8 : 12,
  )
    .translate(0, -0.26, 0)
    .rotateZ(Math.PI * 0.45);
}
