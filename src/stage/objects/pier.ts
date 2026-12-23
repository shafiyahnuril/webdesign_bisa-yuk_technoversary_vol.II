import * as THREE from "three";
import {
  makePierDeckPbrSet,
  makePierPilePbrSet,
  makePierRopePbrSet,
} from "../textures/pier-textures";
import { createRng } from "../util/rng";
import {
  createBarnacleGeometry,
  createMooringRopeGeometry,
  createPierBoltGeometry,
  createWeatheredBeamGeometry,
  createWeatheredPileGeometry,
  createWeatheredPlankGeometry,
} from "./realism-pier";

/** Koordinat (x, z) keempat tiang pancang dermaga — dipakai juga oleh buih tepi air B4. */
export const PIER_POST_POSITIONS = [
  [2.15, -1.2],
  [3.25, -1.2],
  [2.3, -2.5],
  [3.4, -2.5],
] as const;

const TIDE_TICK_Y = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5] as const;

/** Radius pendekatan tiang pancang yang meruncing dari dasar (y=-2.2) ke puncak (y=+1.8). */
function postRadiusAtWorldY(worldY: number): number {
  const localY = THREE.MathUtils.clamp(worldY + 0.2, -2, 2);
  const t = (localY + 2) / 4;
  return THREE.MathUtils.lerp(0.148, 0.105, t);
}

/**
 * Dermaga kayu laut realistis: empat tiang meruncing dengan zonasi basah & alga pasang-surut,
 * 9 papan dek lebar/celah bervariasi yang sedikit melengkung dan aus, balok pengikat + lis tepi,
 * kepala paku besi tempa, gugus teritip di garis air, tanda ukur pasang, dan gulungan tali tambat.
 */
export function createPier(parent: THREE.Object3D): THREE.Group {
  const group = new THREE.Group();
  group.name = "O-PIER";

  const pileMaps = makePierPilePbrSet();
  const deckMaps = makePierDeckPbrSet();
  const ropeMaps = makePierRopePbrSet();

  const pileMaterial = new THREE.MeshStandardMaterial({
    color: "#FFFFFF",
    map: pileMaps.map,
    normalMap: pileMaps.normalMap,
    roughnessMap: pileMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 1,
    metalness: 0,
  });

  const deckMaterial = new THREE.MeshStandardMaterial({
    color: "#FFFFFF",
    map: deckMaps.map,
    normalMap: deckMaps.normalMap,
    roughnessMap: deckMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 1,
    metalness: 0,
  });

  const paintMaterial = new THREE.MeshStandardMaterial({
    color: "#CBC6B2",
    roughness: 0.9,
    metalness: 0,
  });

  const metalMaterial = new THREE.MeshStandardMaterial({
    color: "#4F5456",
    roughness: 0.58,
    metalness: 0.72,
  });

  const shellMaterial = new THREE.MeshStandardMaterial({
    color: "#C4BEAA",
    roughness: 0.88,
    metalness: 0,
  });

  const ropeMaterial = new THREE.MeshStandardMaterial({
    color: "#FFFFFF",
    map: ropeMaps.map,
    normalMap: ropeMaps.normalMap,
    roughnessMap: ropeMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 1,
    metalness: 0,
  });

  const posts = new THREE.InstancedMesh(createWeatheredPileGeometry(), pileMaterial, 4);
  posts.name = "O-PIER-POSTS";

  const ticks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(1.03, 1.03, 0.024, 10, 1, true),
    paintMaterial,
    PIER_POST_POSITIONS.length * TIDE_TICK_Y.length,
  );
  ticks.name = "O-PIER-TICKS";

  const planks = new THREE.InstancedMesh(createWeatheredPlankGeometry(), deckMaterial, 9);
  planks.name = "O-PIER-PLANKS";

  const beams = new THREE.InstancedMesh(createWeatheredBeamGeometry(), deckMaterial, 4);
  beams.name = "O-PIER-BEAMS";

  const bolts = new THREE.InstancedMesh(createPierBoltGeometry(), metalMaterial, 36);
  bolts.name = "O-PIER-BOLTS";

  const shells = new THREE.InstancedMesh(createBarnacleGeometry(), shellMaterial, 32);
  shells.name = "O-PIER-BARNACLES";

  const ropes = new THREE.InstancedMesh(createMooringRopeGeometry(), ropeMaterial, 2);
  ropes.name = "O-PIER-ROPES";

  const transform = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const outward = new THREE.Vector3();
  const tint = new THREE.Color();
  const rng = createRng(912);

  let tickIndex = 0;
  let shellIndex = 0;

  for (let i = 0; i < PIER_POST_POSITIONS.length; i++) {
    const [x, z] = PIER_POST_POSITIONS[i]!;
    const yaw = rng() * Math.PI * 2;
    const tiltX = (rng() - 0.5) * 0.028;
    const tiltZ = (rng() - 0.5) * 0.028;

    transform.position.set(x, -0.2, z);
    transform.rotation.set(tiltX, yaw, tiltZ);
    transform.scale.set(1, 1, 1);
    transform.updateMatrix();
    posts.setMatrixAt(i, transform.matrix);
    posts.setColorAt(i, tint.setRGB(0.9 + rng() * 0.1, 0.9 + rng() * 0.1, 0.88 + rng() * 0.1));

    // Garis ukur pasang-surut mengikuti kelancipan tiang pada setiap ketinggian
    for (const y of TIDE_TICK_Y) {
      const r = postRadiusAtWorldY(y) + 0.006;
      transform.position.set(x, y, z);
      transform.rotation.set(tiltX, 0, tiltZ);
      transform.scale.set(r, 1, r);
      transform.updateMatrix();
      ticks.setMatrixAt(tickIndex++, transform.matrix);
    }

    // Gugus teritip cangkang kapur di sekitar garis pasang (-0.18..+0.26)
    for (let j = 0; j < 8; j++) {
      const y = -0.18 + rng() * 0.44;
      const a = rng() * Math.PI * 2;
      const r = postRadiusAtWorldY(y) + 0.002;
      outward.set(Math.cos(a), (rng() - 0.5) * 0.25, Math.sin(a)).normalize();
      transform.position.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      transform.quaternion.setFromUnitVectors(up, outward);
      const s = 0.017 + rng() * 0.018;
      transform.scale.set(s, s * (0.75 + rng() * 0.5), s);
      transform.updateMatrix();
      shells.setMatrixAt(shellIndex, transform.matrix);
      shells.setColorAt(
        shellIndex,
        tint.setRGB(0.84 + rng() * 0.16, 0.84 + rng() * 0.15, 0.8 + rng() * 0.14),
      );
      shellIndex++;
    }
  }

  // Tali tambat melilit kedua tiang sisi depan yang menghadap laut & kamera
  for (let i = 0; i < 2; i++) {
    const [x, z] = PIER_POST_POSITIONS[i]!;
    transform.position.set(x, 1.38 + (i === 0 ? 0.03 : -0.02), z);
    transform.rotation.set(0, i * 2.2 + 0.6, 0);
    transform.scale.set(1, 1, 1);
    transform.updateMatrix();
    ropes.setMatrixAt(i, transform.matrix);
    ropes.setColorAt(i, tint.setRGB(0.92 - i * 0.06, 0.9 - i * 0.05, 0.86 - i * 0.04));
  }

  // 9 papan dek dengan lebar, celah, pelengkungan, dan pelapukan warna berbeda-beda
  const plankWidths = [0.164, 0.182, 0.172, 0.19, 0.168, 0.184, 0.174, 0.186, 0.162];
  const plankGaps = [0.022, 0.018, 0.026, 0.017, 0.024, 0.019, 0.023, 0.02];
  const totalWidth = plankWidths.reduce((a, b) => a + b, 0) + plankGaps.reduce((a, b) => a + b, 0);
  let cursorX = 2.78 - totalWidth * 0.5;
  let boltIndex = 0;

  for (let i = 0; i < 9; i++) {
    const w = plankWidths[i]!;
    const cx = cursorX + w * 0.5;
    const len = 1.84 + (rng() - 0.5) * 0.07;
    const thickness = 0.072 + (rng() - 0.5) * 0.01;
    const cy = 1.66 + (rng() - 0.5) * 0.014;
    const cz = -1.85 + (rng() - 0.5) * 0.04;
    const roll = (rng() - 0.5) * 0.035;
    const pitch = (rng() - 0.5) * 0.016;
    const yaw = (rng() - 0.5) * 0.012;

    transform.position.set(cx, cy, cz);
    transform.rotation.set(pitch, yaw, roll);
    transform.scale.set(w, thickness, len);
    transform.updateMatrix();
    planks.setMatrixAt(i, transform.matrix);

    // Variasi warna papan kayu tua terkena garam laut (tetap dingin-netral)
    const shade = 0.8 + rng() * 0.22;
    planks.setColorAt(i, tint.setRGB(shade, shade * 0.99, shade * 0.97));

    // Dua kepala paku besi tempa di setiap titik temu papan dengan balok depan (-1.2) dan belakang (-2.5)
    for (const bz of [-1.2, -2.5]) {
      for (const side of [-1, 1]) {
        const bx = cx + side * w * 0.27 + (rng() - 0.5) * 0.008;
        const bzz = bz + (rng() - 0.5) * 0.014;
        transform.position.set(bx, cy + thickness * 0.48, bzz);
        transform.rotation.set(0, rng() * Math.PI, 0);
        transform.scale.setScalar(0.88 + rng() * 0.22);
        transform.updateMatrix();
        bolts.setMatrixAt(boltIndex++, transform.matrix);
      }
    }

    cursorX += w + (plankGaps[i] ?? 0);
  }

  // 2 balok melintang utama penopang papan + 2 balok lis tepi samping
  const beamConfigs: Array<[number, number, number, number, number, number]> = [
    [2.78, 1.54, -1.2, 1.82, 0.145, 0.14],
    [2.78, 1.54, -2.5, 1.82, 0.145, 0.14],
    [2.78 - totalWidth * 0.5 - 0.03, 1.58, -1.85, 0.07, 0.16, 1.88],
    [2.78 + totalWidth * 0.5 + 0.03, 1.58, -1.85, 0.07, 0.16, 1.88],
  ];
  for (let i = 0; i < beamConfigs.length; i++) {
    const [bx, by, bz, sx, sy, sz] = beamConfigs[i]!;
    transform.position.set(bx, by, bz);
    transform.rotation.set(0, 0, 0);
    transform.scale.set(sx, sy, sz);
    transform.updateMatrix();
    beams.setMatrixAt(i, transform.matrix);
    beams.setColorAt(i, tint.setScalar(0.74 + rng() * 0.12));
  }

  for (const mesh of [posts, ticks, planks, beams, bolts, shells, ropes]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  group.add(posts, ticks, planks, beams, bolts, shells, ropes);
  parent.add(group);
  return group;
}
