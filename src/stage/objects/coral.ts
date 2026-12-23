import * as THREE from "three";
import {
  makeBrainCoralPbrSet,
  makeReefRockPbrSet,
  makeSeabedSandPbrSet,
  makeStaghornPbrSet,
  makeTableCoralPbrSet,
} from "../textures/coral-textures";
import { clamp01, smoothstep } from "../util/math";
import { createRng, rngRange } from "../util/rng";
import {
  createBrainCoralGeometry,
  createReefRockGeometry,
  createRubbleGeometry,
  createSeabedGeometry,
  createStaghornGeometry,
  createTableCoralGeometry,
} from "./realism-coral";

// Pigmen koloni karang alami yang teduh (olive, ochre dingin, mauve, sage) — tetap patuh palet Babak I
const PIGMENTS = [
  "#8F7654",
  "#6E8258",
  "#8D756A",
  "#786F54",
  "#7E6E85",
  "#748863",
  "#697E75",
  "#88805E",
];
const BONE = new THREE.Color("#E8E1CE");

interface ColonyInstance {
  matrix: THREE.Matrix4;
  pigment: THREE.Color;
  delay: number;
}

interface ColonyBatch {
  mesh: THREE.InstancedMesh;
  instances: ColonyInstance[];
  compactCount: number;
}

/**
 * Terumbu karang realistis (instanced): koloni karang bercabang 3 tingkat (staghorn),
 * karang otak beralur meandroid, karang meja bertangkai bertepi keriting, batu karang
 * bererosi, pecahan kerikil karang, dan dasar pasir bergelombang dengan kaustik halus.
 */
export class CoralReef {
  readonly group = new THREE.Group();
  private readonly batches: ColonyBatch[];
  private readonly rubbleMesh: THREE.InstancedMesh;
  private readonly rubbleCompactCount: number;
  private bleach = -1;
  private readonly color = new THREE.Color();
  private readonly causticUniforms = {
    uCausticTime: { value: 0 },
    uCausticStrength: { value: 0.32 },
  };

  constructor(parent: THREE.Object3D, compact = false) {
    this.group.name = "O-CORAL";

    const staghornMaps = makeStaghornPbrSet();
    const brainMaps = makeBrainCoralPbrSet();
    const tableMaps = makeTableCoralPbrSet();
    const rockMaps = makeReefRockPbrSet();
    const sandMaps = makeSeabedSandPbrSet();

    const staghornMat = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      map: staghornMaps.map,
      normalMap: staghornMaps.normalMap,
      roughnessMap: staghornMaps.roughnessMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 1,
      metalness: 0,
      vertexColors: true,
      envMapIntensity: 0.32,
    });

    const brainMat = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      map: brainMaps.map,
      normalMap: brainMaps.normalMap,
      roughnessMap: brainMaps.roughnessMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 1,
      metalness: 0,
      vertexColors: true,
      envMapIntensity: 0.3,
    });

    const tableMat = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      map: tableMaps.map,
      normalMap: tableMaps.normalMap,
      roughnessMap: tableMaps.roughnessMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 1,
      metalness: 0,
      vertexColors: true,
      envMapIntensity: 0.32,
    });

    // 4 batch instanced: 2 varian staghorn, 1 brain, 1 table (hemat draw call termasuk pass transmisi)
    const instances: ColonyInstance[][] = [[], [], [], []];
    const compactCounts = [0, 0, 0, 0];
    const rockMatrices: THREE.Matrix4[] = [];
    const rubbleMatrices: THREE.Matrix4[] = [];
    const clusterPoints: Array<[number, number]> = [];
    let rubbleCompactCount = 0;

    const rng = createRng(404);
    const transform = new THREE.Object3D();
    const cellOrder = [8, 9, 2, 3, 14, 15, 7, 10, 1, 4, 13, 16, 0, 5, 6, 11, 12, 17];

    for (let c = 0; c < 18; c++) {
      const cell = cellOrder[c]!;
      const x = -5.5 + (cell % 6) * 2.15 + rngRange(rng, -0.28, 0.28);
      const z = -2.7 + Math.floor(cell / 6) * 1.55 + rngRange(rng, -0.25, 0.25);
      const y = -3.96;
      clusterPoints.push([x, z]);

      const pigment = new THREE.Color(PIGMENTS[c % PIGMENTS.length]!);
      const delay = (c % 5) * 0.055;

      const add = (
        batch: number,
        dx: number,
        dy: number,
        dz: number,
        sx: number,
        sy: number,
        sz: number,
        ry = 0,
        rz = 0,
        rx = 0,
        tintJitter = 0,
      ) => {
        transform.position.set(x + dx, y + dy, z + dz);
        transform.rotation.set(rx, ry, rz);
        transform.scale.set(sx, sy, sz);
        transform.updateMatrix();
        const col = pigment.clone();
        if (tintJitter !== 0)
          col.offsetHSL(tintJitter * 0.03, tintJitter * 0.05, tintJitter * 0.04);
        instances[batch]!.push({ matrix: transform.matrix.clone(), pigment: col, delay });
      };

      // Gugus karang bercabang (staghorn) — 2 varian siluet agar tidak seragam
      if (c % 3 !== 1) {
        const count = c % 3 === 0 ? 4 : 2;
        for (let b = 0; b < count; b++) {
          const a = (b / count) * Math.PI * 2 + rng() * 0.45;
          const dist = 0.14 + rng() * 0.2;
          const batchIdx = b % 2 === 0 ? 0 : 1;
          add(
            batchIdx,
            Math.cos(a) * dist,
            0.04,
            Math.sin(a) * dist * 0.85,
            0.82 + rng() * 0.34,
            0.68 + rng() * 0.56,
            0.82 + rng() * 0.32,
            a + rng() * 0.8,
            (rng() - 0.5) * 0.38,
            (rng() - 0.5) * 0.22,
            rng() - 0.5,
          );
        }
      }

      // Gugus karang otak/masif beralur
      if (c % 3 === 1) {
        for (let b = 0; b < 2; b++) {
          add(
            2,
            b ? 0.28 : -0.18,
            b ? 0.24 : 0.36,
            b ? 0.12 : -0.09,
            0.46 + rng() * 0.16,
            0.38 + rng() * 0.14,
            0.44 + rng() * 0.15,
            rng() * Math.PI * 2,
            (rng() - 0.5) * 0.18,
            (rng() - 0.5) * 0.16,
            rng() - 0.5,
          );
        }
      }

      // Gugus karang meja bertingkat
      if (c % 3 === 2) {
        add(3, -0.05, 0.66, 0.08, 0.72, 0.82, 0.56, rng() * Math.PI * 2, 0.07, -0.04, 0.2);
        add(3, 0.26, 0.9, -0.08, 0.52, 0.72, 0.44, rng() * Math.PI * 2, -0.11, 0.05, -0.2);
      }

      // Batu dasar terumbu bererosi
      transform.position.set(x, y - 0.04, z);
      transform.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      transform.scale.set(0.68 + rng() * 0.18, 0.22 + rng() * 0.08, 0.54 + rng() * 0.16);
      transform.updateMatrix();
      rockMatrices.push(transform.matrix.clone());

      // Pecahan kerikil karang di sekeliling batu dasar (2 per gugus)
      for (let r = 0; r < 2; r++) {
        const ra = rng() * Math.PI * 2;
        const rd = 0.56 + rng() * 0.48;
        transform.position.set(x + Math.cos(ra) * rd, y - 0.17, z + Math.sin(ra) * rd);
        transform.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
        const rs = 0.075 + rng() * 0.08;
        transform.scale.set(rs * (1 + rng() * 0.5), rs, rs * (0.8 + rng() * 0.4));
        transform.updateMatrix();
        rubbleMatrices.push(transform.matrix.clone());
      }

      if (c === 7) {
        instances.forEach((items, i) => {
          compactCounts[i] = items.length;
        });
        rubbleCompactCount = rubbleMatrices.length;
      }
    }

    const batchSpecs: Array<{
      name: string;
      geometry: THREE.BufferGeometry;
      material: THREE.MeshStandardMaterial;
    }> = [
      { name: "O-CORAL-BRANCHES", geometry: createStaghornGeometry(0), material: staghornMat },
      { name: "O-CORAL-BRANCHES-B", geometry: createStaghornGeometry(1), material: staghornMat },
      { name: "O-CORAL-BOULDERS", geometry: createBrainCoralGeometry(0), material: brainMat },
      { name: "O-CORAL-TABLES", geometry: createTableCoralGeometry(0), material: tableMat },
    ];

    this.batches = instances.map((items, i) => {
      const spec = batchSpecs[i]!;
      const mesh = new THREE.InstancedMesh(spec.geometry, spec.material, items.length);
      mesh.name = spec.name;
      items.forEach((item, j) => mesh.setMatrixAt(j, item.matrix));
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
      return { mesh, instances: items, compactCount: compactCounts[i]! };
    });

    const rockMaterial = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      map: rockMaps.map,
      normalMap: rockMaps.normalMap,
      roughnessMap: rockMaps.roughnessMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 1,
      metalness: 0,
      vertexColors: true,
      envMapIntensity: 0.25,
    });

    const rocks = new THREE.InstancedMesh(createReefRockGeometry(), rockMaterial, 18);
    rocks.name = "O-CORAL-BASES";
    rockMatrices.forEach((matrix, i) => rocks.setMatrixAt(i, matrix));
    rocks.instanceMatrix.needsUpdate = true;
    this.group.add(rocks);

    const rubbleMat = new THREE.MeshStandardMaterial({
      color: "#9E967E",
      map: rockMaps.map,
      normalMap: rockMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.94,
      metalness: 0,
    });
    this.rubbleMesh = new THREE.InstancedMesh(
      createRubbleGeometry(),
      rubbleMat,
      rubbleMatrices.length,
    );
    this.rubbleMesh.name = "O-CORAL-RUBBLE";
    rubbleMatrices.forEach((matrix, i) => this.rubbleMesh.setMatrixAt(i, matrix));
    this.rubbleMesh.instanceMatrix.needsUpdate = true;
    this.rubbleCompactCount = rubbleCompactCount;
    this.group.add(this.rubbleMesh);

    // Dasar pasir bergelombang dengan oklusi kontak di bawah gugus karang + kaustik halus bergerak
    const sandGeometry = createSeabedGeometry(clusterPoints);
    const sandMaterial = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      map: sandMaps.map,
      normalMap: sandMaps.normalMap,
      roughnessMap: sandMaps.roughnessMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 1,
      metalness: 0,
      vertexColors: true,
      envMapIntensity: 0.2,
    });
    sandMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uCausticTime = this.causticUniforms.uCausticTime;
      shader.uniforms.uCausticStrength = this.causticUniforms.uCausticStrength;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSeabedWorldPos;")
        .replace(
          "#include <worldpos_vertex>",
          "#include <worldpos_vertex>\nvSeabedWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform float uCausticTime;
uniform float uCausticStrength;
varying vec3 vSeabedWorldPos;`,
        )
        .replace(
          "#include <dithering_fragment>",
          `vec2 cp = vSeabedWorldPos.xz * 1.15;
float ct = uCausticTime * 0.72;
float cw1 = sin(cp.x * 2.1 + ct + sin(cp.y * 1.8 - ct * 0.7) * 1.1);
float cw2 = sin(cp.y * 2.4 - ct * 0.85 + cos(cp.x * 1.9 + ct * 0.55) * 1.0);
float cw3 = sin((cp.x + cp.y) * 1.65 + ct * 0.6);
float causticNet = pow(max(0.0, 1.0 - abs(cw1 + cw2 * 0.75 + cw3 * 0.45) * 0.52), 3.4);
float causticFade = exp(-dot(vSeabedWorldPos.xz, vSeabedWorldPos.xz) * 0.022);
gl_FragColor.rgb += vec3(0.46, 0.78, 0.88) * causticNet * causticFade * uCausticStrength;
#include <dithering_fragment>`,
        );
    };

    const sand = new THREE.Mesh(sandGeometry, sandMaterial);
    sand.name = "O-REEF-SEABED";
    sand.position.set(0, -4.16, -1.2);
    this.group.add(sand);

    parent.add(this.group);
    this.setCompact(compact);
    this.setBleach(0);
  }

  setCompact(compact: boolean): void {
    this.batches.forEach((batch) => {
      batch.mesh.count = compact ? batch.compactCount : batch.instances.length;
    });
    const bases = this.group.getObjectByName("O-CORAL-BASES") as THREE.InstancedMesh;
    bases.count = compact ? 8 : 18;
    this.rubbleMesh.count = compact
      ? this.rubbleCompactCount
      : this.rubbleMesh.instanceMatrix.count;
    this.group.userData.clusterCount = compact ? 8 : 18;
  }

  /** Pemutihan karang bertahap per koloni (0 = sehat alami, 1 = memutih tulang kapur). */
  setBleach(amount: number): void {
    const value = clamp01(amount);
    if (value === this.bleach) return;
    this.bleach = value;
    const color = this.color;
    this.batches.forEach((batch) => {
      batch.instances.forEach((item, i) => {
        color.copy(item.pigment).lerp(BONE, smoothstep(item.delay, 1, value));
        batch.mesh.setColorAt(i, color);
      });
      batch.mesh.instanceColor!.needsUpdate = true;
    });
    this.group.userData.bleach = value;
  }

  /** Memperbarui fase kaustik matahari halus pada dasar pasir laut. */
  setCausticTime(time: number, strength = 0.32): void {
    this.causticUniforms.uCausticTime.value = time;
    this.causticUniforms.uCausticStrength.value = strength;
  }
}
