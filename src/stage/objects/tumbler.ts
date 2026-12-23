import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { QualityConfig } from "../quality";
import { makeBrushedMetalSet, makeCeramicGlazeSet, type PbrTextureSet } from "../textures/pbr-maps";
import { makeTumblerCoat } from "../textures/tumbler-coat";
import { ContactShadow } from "./contact-shadow";

export const TUMBLER_SPECS = {
  totalHeight: 2.22,
  bodyColor: "#0F8B8D",
  bodyRoughness: 0.55,
  bodyMetalness: 0.1,
  lidColor: "#1D2B33",
  ringColor: "#C8D5DE",
  plinthRadius: 0.5,
  plinthHeight: 0.25,
  plinthColor: "#DCE4D9",
  desktopX: 14.0,
  portraitX: 13.2,
} as const;

/** Profil lathe 13 titik (r, y) tumbler 500 ml sesuai docs/07 bagian 3.9. */
export const TUMBLER_PROFILE: readonly (readonly [number, number])[] = [
  [0, 0.016],
  [0.28, 0.0],
  [0.321, 0.022],
  [0.337, 0.08],
  [0.341, 0.27],
  [0.341, 0.44],
  [0.339, 0.65],
  [0.336, 0.93],
  [0.334, 1.25],
  [0.332, 1.55],
  [0.329, 1.64],
  [0.313, 1.748],
  [0.282, 1.806],
  [0.252, 1.832],
  [0.246, 1.867],
  [0, 1.867],
];

function createPlinthGeometry(radialSegments: number): THREE.BufferGeometry {
  const radius = TUMBLER_SPECS.plinthRadius;
  const half = TUMBLER_SPECS.plinthHeight / 2;
  return lathe(
    [
      [0, -half],
      [radius, -half],
      [radius, half - 0.018],
      [radius - 0.021, half],
      [0, half],
    ],
    Math.round(radialSegments * (2 / 3)),
  );
}

function createBodyGeometry(radialSegments: number): THREE.BufferGeometry {
  const geom = lathe(TUMBLER_PROFILE, radialSegments);
  const position = geom.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const x = position.getX(vertex);
    const y = position.getY(vertex);
    const z = position.getZ(vertex);
    const falloff = Math.exp(-(((y - 0.47) / 0.21) ** 2));
    const dip = 0.026 * falloff * Math.max(0, Math.cos(Math.atan2(x, z) - 0.72)) ** 18;
    position.setXYZ(vertex, x * (1 - dip), y, z * (1 - dip));
  }
  smoothLathe(geom, TUMBLER_PROFILE.length, radialSegments);
  return geom;
}

function createLidGeometry(radialSegments: number): THREE.BufferGeometry {
  const profile = [
    [0.225, 1.863],
    [0.258, 1.865],
    [0.267, 1.881],
    [0.267, 1.916],
    [0.255, 1.924],
    [0.266, 1.94],
    [0.266, 2.046],
    [0.258, 2.069],
    [0.229, 2.086],
    [0.205, 2.088],
    [0.192, 2.074],
    [0, 2.071],
  ] as const;
  const lid = lathe(profile, radialSegments);
  const positions = lid.getAttribute("position");
  for (let ring = 0; ring <= radialSegments; ring++) {
    for (const row of [5, 6]) {
      const vertex = ring * profile.length + row;
      const scale = ring % 2 === 0 ? 0.978 : 1;
      positions.setXYZ(
        vertex,
        positions.getX(vertex) * scale,
        positions.getY(vertex),
        positions.getZ(vertex) * scale,
      );
    }
  }
  smoothLathe(lid, profile.length, radialSegments);
  return lid;
}

function lathe(profile: readonly (readonly [number, number])[], radialSegments: number) {
  const geometry = new THREE.LatheGeometry(
    profile.map(([radius, y]) => new THREE.Vector2(radius, y)),
    radialSegments,
  );
  if (!profile.some(([radius]) => radius === 0)) return geometry;
  const original = geometry.index!;
  const indices = [];
  for (let face = 0; face < original.count; face += 3) {
    const triangle = [original.getX(face), original.getX(face + 1), original.getX(face + 2)];
    const axisVertices = triangle.filter((vertex) => profile[vertex % profile.length]![0] === 0);
    if (axisVertices.length < 2) indices.push(...triangle);
  }
  geometry.setIndex(indices);
  return geometry;
}

function smoothLathe(geometry: THREE.BufferGeometry, rows: number, radialSegments: number) {
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal");
  const seam = new THREE.Vector3();
  for (let row = 0; row < rows; row++) {
    const last = row + rows * radialSegments;
    seam
      .set(
        normals.getX(row) + normals.getX(last),
        normals.getY(row) + normals.getY(last),
        normals.getZ(row) + normals.getZ(last),
      )
      .normalize();
    normals.setXYZ(row, seam.x, seam.y, seam.z);
    normals.setXYZ(last, seam.x, seam.y, seam.z);
  }
}

function createRingGeometry(radialSegments: number): THREE.BufferGeometry {
  const foot = lathe(
    [
      [0.329, 0.037],
      [0.34, 0.05],
      [0.345, 0.064],
      [0.343, 0.116],
      [0.337, 0.124],
    ],
    radialSegments,
  );
  const lip = lathe(
    [
      [0.275, 1.811],
      [0.264, 1.828],
      [0.259, 1.848],
      [0.259, 1.867],
      [0.249, 1.871],
    ],
    radialSegments,
  );
  const rings = mergeGeometries([foot, lip])!;
  foot.dispose();
  lip.dispose();
  return rings;
}

function createHandleGeometry(): THREE.BufferGeometry {
  const loop = new THREE.TorusGeometry(0.12, 0.031, 8, 22).scale(1.28, 0.72, 1);
  loop.rotateY(-0.37);
  loop.translate(0, 2.111, 0);
  return loop;
}

export class Tumbler {
  readonly group = new THREE.Group();
  readonly plinthMesh: THREE.Mesh;
  readonly vesselGroup = new THREE.Group();
  readonly bodyMesh: THREE.Mesh;
  readonly lidMesh: THREE.Mesh;
  readonly ringMesh: THREE.Mesh;
  readonly handleMesh: THREE.Mesh;

  private radialSegments: number;
  private readonly handleGeometry: THREE.BufferGeometry;
  private readonly coat = makeTumblerCoat();
  private readonly footShadow: ContactShadow;
  private readonly materials: THREE.Material[] = [];
  private readonly textureSets: PbrTextureSet[] = [];

  constructor(parent: THREE.Object3D, radialSegments = 48) {
    this.radialSegments = radialSegments;
    this.group.name = "O-TUMBLER-PLINTH";
    this.group.position.set(TUMBLER_SPECS.desktopX, 0, 0);

    const metalSet = makeBrushedMetalSet(256, 1, 1);
    const stoneSet = makeCeramicGlazeSet(256);
    this.textureSets.push(metalSet, stoneSet);

    // O-PLINTH: batu kapur matte berglasir ringan
    const plinthGeom = createPlinthGeometry(radialSegments);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: TUMBLER_SPECS.plinthColor,
      map: stoneSet.map ?? null,
      normalMap: stoneSet.normalMap ?? null,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: stoneSet.roughnessMap ?? null,
      roughness: 0.78,
      metalness: 0.02,
    });
    this.plinthMesh = new THREE.Mesh(plinthGeom, plinthMat);
    this.plinthMesh.name = "O-PLINTH";
    this.plinthMesh.position.set(0, TUMBLER_SPECS.plinthHeight * 0.5, 0);

    // Tumbler berdiri di y = 0.25 (di atas plinth)
    this.vesselGroup.name = "O-TUMBLER";
    this.vesselGroup.position.set(0, TUMBLER_SPECS.plinthHeight, 0);

    // Badan teal powder-coat matte (map tetap null sesuai kontrak tumbler.test.ts)
    const bodyGeom = createBodyGeometry(radialSegments);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: TUMBLER_SPECS.bodyColor,
      bumpMap: this.coat,
      bumpScale: 0.021,
      roughnessMap: this.coat,
      roughness: TUMBLER_SPECS.bodyRoughness,
      metalness: TUMBLER_SPECS.bodyMetalness,
      envMapIntensity: 1.05,
    });
    this.bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);

    // Tutup & pegangan dark anodized metal kontras
    const lidGeom = createLidGeometry(radialSegments);
    const lidMat = new THREE.MeshStandardMaterial({
      color: TUMBLER_SPECS.lidColor,
      normalMap: metalSet.normalMap ?? null,
      normalScale: new THREE.Vector2(0.13, 0.13),
      roughness: 0.43,
      metalness: 0.23,
      envMapIntensity: 1.25,
    });
    this.lidMesh = new THREE.Mesh(lidGeom, lidMat);

    // Cincin stainless sikat bawah y 0.06..0.16
    const ringMat = new THREE.MeshStandardMaterial({
      color: TUMBLER_SPECS.ringColor,
      normalMap: metalSet.normalMap ?? null,
      normalScale: new THREE.Vector2(0.065, 0.065),
      roughness: 0.31,
      metalness: 0.9,
      envMapIntensity: 1.35,
    });
    this.ringMesh = new THREE.Mesh(createRingGeometry(radialSegments), ringMat);

    // Pegangan tutup: Torus(r 0.11, tabung 0.02) tegak hingga puncak y = 2.22
    this.handleGeometry = createHandleGeometry();
    this.handleMesh = new THREE.Mesh(this.handleGeometry, lidMat);

    this.vesselGroup.add(this.bodyMesh, this.lidMesh, this.ringMesh, this.handleMesh);
    this.group.add(this.plinthMesh, this.vesselGroup);
    this.footShadow = new ContactShadow(this.group);
    this.footShadow.setPosition(0, TUMBLER_SPECS.plinthHeight + 0.001, 0);
    this.footShadow.setScale(0.91);
    this.footShadow.setOpacity(0.52);

    this.materials.push(plinthMat, bodyMat, lidMat, ringMat);

    parent.add(this.group);
  }

  setQuality(config: QualityConfig): void {
    const nextSegments = config.tier === "low" ? 24 : config.tier === "medium" ? 36 : 48;
    if (this.radialSegments === nextSegments) return;
    this.radialSegments = nextSegments;

    this.plinthMesh.geometry.dispose();
    this.plinthMesh.geometry = createPlinthGeometry(nextSegments);

    this.bodyMesh.geometry.dispose();
    this.bodyMesh.geometry = createBodyGeometry(nextSegments);

    this.lidMesh.geometry.dispose();
    this.lidMesh.geometry = createLidGeometry(nextSegments);

    this.ringMesh.geometry.dispose();
    this.ringMesh.geometry = createRingGeometry(nextSegments);
    const material = this.bodyMesh.material as THREE.MeshStandardMaterial;
    material.bumpMap = config.tier === "low" ? null : this.coat;
    material.needsUpdate = true;
  }

  setPlacementX(x: number): void {
    this.group.position.x = x;
  }

  setTurnAngle(radians: number): void {
    this.vesselGroup.rotation.y = radians;
  }

  reset(): void {
    this.group.visible = true;
    this.group.position.set(TUMBLER_SPECS.desktopX, 0, 0);
    this.vesselGroup.rotation.set(0, 0, 0);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.plinthMesh.geometry.dispose();
    this.bodyMesh.geometry.dispose();
    this.lidMesh.geometry.dispose();
    this.ringMesh.geometry.dispose();
    this.handleGeometry.dispose();
    this.footShadow.dispose();
    for (const m of this.materials) m.dispose();
    for (const s of this.textureSets) s.dispose();
    this.coat.dispose();
  }
}
