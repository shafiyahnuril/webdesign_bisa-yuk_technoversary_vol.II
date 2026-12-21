import * as THREE from "three";
import { disposeObject } from "../../../stage/util/dispose";
import { createRng, rngRange } from "../../../stage/util/rng";
import {
  createBrainCoralGeometry,
  createReefRockGeometry,
  createRubbleGeometry,
  createSeabedGeometry,
  createStaghornGeometry,
  createTableCoralGeometry,
} from "../realism/coral/geometries";
import {
  makeBrainCoralPbrSet,
  makeReefRockPbrSet,
  makeSeabedSandPbrSet,
  makeStaghornPbrSet,
  makeTableCoralPbrSet,
} from "../realism/coral/textures";

// Palet pigmen identik dengan coral.ts v1 (mode normal tanpa pemutihan)
const PIGMENTS = ["#96764E", "#7A8050", "#A17761", "#807050", "#866F82", "#7F885D"] as const;
const CELL_ORDER = [8, 9, 2, 3, 14, 15, 7, 10, 1, 4, 13, 16, 0, 5, 6, 11, 12, 17] as const;

interface InstanceEntry {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

/**
 * Varian v3: realisme natural dengan kode Three.js prosedural murni
 * (tanpa Sculta, tanpa GLB, tanpa gambar eksternal).
 */
export async function build(): Promise<{ root: THREE.Object3D; dispose(): void }> {
  const root = new THREE.Group();
  root.name = "O-CORAL-V3";

  const stagMaps = makeStaghornPbrSet(512);
  const brainMaps = makeBrainCoralPbrSet(512);
  const tableMaps = makeTableCoralPbrSet(512);
  const rockMaps = makeReefRockPbrSet(256);
  const sandMaps = makeSeabedSandPbrSet(512);

  const stagMaterial = new THREE.MeshStandardMaterial({
    color: "#FFFFFF",
    map: stagMaps.map,
    normalMap: stagMaps.normalMap,
    roughnessMap: stagMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    envMapIntensity: 0.4,
  });

  const brainMaterial = new THREE.MeshStandardMaterial({
    color: "#FFFFFF",
    map: brainMaps.map,
    normalMap: brainMaps.normalMap,
    roughnessMap: brainMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    envMapIntensity: 0.4,
  });

  const tableMaterial = new THREE.MeshStandardMaterial({
    color: "#FFFFFF",
    map: tableMaps.map,
    normalMap: tableMaps.normalMap,
    roughnessMap: tableMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    envMapIntensity: 0.4,
  });

  const rockMaterial = new THREE.MeshStandardMaterial({
    color: "#FFFFFF",
    map: rockMaps.map,
    normalMap: rockMaps.normalMap,
    roughnessMap: rockMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    envMapIntensity: 0.3,
  });

  const rubbleMaterial = new THREE.MeshStandardMaterial({
    color: "#8C8673",
    map: rockMaps.map,
    normalMap: rockMaps.normalMap,
    roughnessMap: rockMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.25,
  });

  const sandMaterial = new THREE.MeshStandardMaterial({
    color: "#FFFFFF",
    map: sandMaps.map,
    normalMap: sandMaps.normalMap,
    roughnessMap: sandMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    envMapIntensity: 0.25,
  });

  // Gunakan seed 404 yang sama agar posisi 18 gugus identik dengan v1
  const rng = createRng(404);
  const detailRng = createRng(9404);
  const transform = new THREE.Object3D();

  const stagBuckets: InstanceEntry[][] = [[], [], []];
  const brainBuckets: InstanceEntry[][] = [[], []];
  const tableBuckets: InstanceEntry[][] = [[], []];
  const rockMatrices: THREE.Matrix4[] = [];
  const rubbleEntries: InstanceEntry[] = [];
  const clusterPoints: [number, number][] = [];

  for (let c = 0; c < 18; c++) {
    const cell = CELL_ORDER[c]!;
    const x = -5.5 + (cell % 6) * 2.15 + rngRange(rng, -0.28, 0.28);
    const z = -2.7 + Math.floor(cell / 6) * 1.55 + rngRange(rng, -0.25, 0.25);
    const y = -3.96;
    clusterPoints.push([x, z]);

    const basePigment = new THREE.Color(PIGMENTS[c % PIGMENTS.length]!);

    const pushItem = (
      bucket: InstanceEntry[],
      dx: number,
      dy: number,
      dz: number,
      sx: number,
      sy: number,
      sz: number,
      rx = 0,
      ry = 0,
      rz = 0,
      tintJitter = 0.06,
    ) => {
      transform.position.set(x + dx, y + dy, z + dz);
      transform.rotation.set(rx, ry, rz);
      transform.scale.set(sx, sy, sz);
      transform.updateMatrix();
      const tone = 1 + rngRange(detailRng, -tintJitter, tintJitter);
      // Angkat sedikit kecerahan pigmen agar mengimbangi AO pangkal pada warna vertex
      const color = basePigment.clone().multiplyScalar(1.14 * tone);
      bucket.push({ matrix: transform.matrix.clone(), color });
    };

    // Karang bercabang (6 batang pada c%3===0, 2 batang pendamping pada c%3===2)
    if (c % 3 !== 1) {
      const count = c % 3 === 0 ? 6 : 2;
      for (let b = 0; b < count; b++) {
        const a = (b / count) * Math.PI * 2 + rng() * 0.25;
        const sx = 0.8 + rng() * 0.28;
        const sy = 0.62 + rng() * 0.52;
        const sz = 0.8 + rng() * 0.25;
        const rz = (rng() - 0.5) * 0.42;
        const rx = rngRange(detailRng, -0.14, 0.14);
        const variantIdx = (c + b) % stagBuckets.length;
        pushItem(
          stagBuckets[variantIdx]!,
          Math.cos(a) * 0.22,
          0.04,
          Math.sin(a) * 0.18,
          sx,
          sy,
          sz,
          rx,
          a,
          rz,
        );
      }
    }

    // Karang otak / masif (2 kubah asimetris pada c%3===1)
    if (c % 3 === 1) {
      for (let b = 0; b < 2; b++) {
        const sx = 0.48 + rng() * 0.14;
        const sy = 0.42 + rng() * 0.13;
        const sz = 0.47 + rng() * 0.11;
        const ry = rng() * 3;
        const variantIdx = (c + b) % brainBuckets.length;
        pushItem(
          brainBuckets[variantIdx]!,
          b ? 0.27 : -0.18,
          b ? 0.28 : 0.43,
          b ? 0.1 : -0.09,
          sx,
          sy,
          sz,
          rngRange(detailRng, -0.12, 0.12),
          ry,
          rngRange(detailRng, -0.12, 0.12),
        );
      }
    }

    // Karang meja bertingkat + tangkai (c%3===2)
    if (c % 3 === 2) {
      const ry0 = rng() * 3;
      const ry1 = rng() * 3;
      pushItem(tableBuckets[0]!, -0.05, 0.68, 0.08, 0.67, 1, 0.48, 0.03, ry0, 0.05);
      pushItem(tableBuckets[1]!, 0.23, 0.92, -0.08, 0.48, 1, 0.4, -0.04, ry1, -0.1);
    }

    // Batu dasar terumbu
    transform.position.set(x, y - 0.04, z);
    transform.rotation.set(0, rng() * 3, 0);
    transform.scale.set(0.72, 0.22, 0.58);
    transform.updateMatrix();
    rockMatrices.push(transform.matrix.clone());

    // 3 pecahan kerikil karang tersebar di tepi pangkal tiap gugus
    for (let k = 0; k < 3; k++) {
      const ang = rngRange(detailRng, 0, Math.PI * 2);
      const dist = rngRange(detailRng, 0.62, 1.08);
      transform.position.set(x + Math.cos(ang) * dist, -4.11, z + Math.sin(ang) * dist * 0.85);
      transform.rotation.set(
        rngRange(detailRng, -0.2, 0.2),
        rngRange(detailRng, 0, Math.PI * 2),
        rngRange(detailRng, -0.2, 0.2),
      );
      const rs = rngRange(detailRng, 0.07, 0.17);
      transform.scale.set(
        rs * rngRange(detailRng, 0.9, 1.4),
        rs * 0.65,
        rs * rngRange(detailRng, 0.8, 1.3),
      );
      transform.updateMatrix();
      const pebbleTone = rngRange(detailRng, 0.78, 1.12);
      rubbleEntries.push({
        matrix: transform.matrix.clone(),
        color: new THREE.Color("#9B937E").multiplyScalar(pebbleTone),
      });
    }
  }

  const mountBatch = (
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    entries: InstanceEntry[],
  ) => {
    const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
    mesh.name = name;
    entries.forEach((entry, idx) => {
      mesh.setMatrixAt(idx, entry.matrix);
      mesh.setColorAt(idx, entry.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    root.add(mesh);
  };

  stagBuckets.forEach((entries, i) => {
    mountBatch(`O-CORAL-V3-STAG-${i}`, createStaghornGeometry(i), stagMaterial, entries);
  });
  brainBuckets.forEach((entries, i) => {
    mountBatch(`O-CORAL-V3-BRAIN-${i}`, createBrainCoralGeometry(i), brainMaterial, entries);
  });
  tableBuckets.forEach((entries, i) => {
    mountBatch(`O-CORAL-V3-TABLE-${i}`, createTableCoralGeometry(i), tableMaterial, entries);
  });

  const rocks = new THREE.InstancedMesh(
    createReefRockGeometry(),
    rockMaterial,
    rockMatrices.length,
  );
  rocks.name = "O-CORAL-V3-BASES";
  rockMatrices.forEach((m, i) => rocks.setMatrixAt(i, m));
  rocks.instanceMatrix.needsUpdate = true;
  root.add(rocks);

  mountBatch("O-CORAL-V3-RUBBLE", createRubbleGeometry(), rubbleMaterial, rubbleEntries);

  const seabed = new THREE.Mesh(createSeabedGeometry(clusterPoints), sandMaterial);
  seabed.name = "O-CORAL-V3-SEABED";
  seabed.position.set(0, -4.16, -1.2);
  root.add(seabed);

  return {
    root,
    dispose() {
      disposeObject(root);
      stagMaps.dispose();
      brainMaps.dispose();
      tableMaps.dispose();
      rockMaps.dispose();
      sandMaps.dispose();
    },
  };
}
