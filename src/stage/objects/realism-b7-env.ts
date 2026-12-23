// Lingkungan panggung B7: lantai paving beton, dinding plester, dan debu halus.
// Dibangun di dalam modul milik paket ini (b7 tidak mengubah b10) dan diwarnai mengikuti palet c7 -> c8.
import * as THREE from "three";
import type { StageSize } from "../stage";
import { makePavingSet } from "../textures/floor-b7";
import { makeWallSet } from "../textures/wall-b7";
import type { QualityTier } from "../quality";
import { DustMotes } from "./realism-dust";

// Warna dasar material (di-linear-kan oleh THREE.Color) untuk lantai dan dinding.
const C7_FLOOR = new THREE.Color("#3A606C");
const C8_FLOOR = new THREE.Color("#3D756C");
const C7_WALL = new THREE.Color("#224C59");
const C8_WALL = new THREE.Color("#23635C");

export class BinEnvironment {
  readonly group = new THREE.Group();
  readonly floorMesh: THREE.Mesh;
  readonly wallMesh: THREE.Mesh;
  readonly motes: DustMotes;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly floorMaterial: THREE.MeshStandardMaterial;
  private readonly wallMaterial: THREE.MeshStandardMaterial;
  private readonly paving: ReturnType<typeof makePavingSet>;
  private readonly wall: ReturnType<typeof makeWallSet>;

  constructor(parent: THREE.Object3D, quality: QualityTier = "high") {
    this.group.name = "B7_ENV";

    const pavingSize = quality === "low" ? 256 : 512;
    const wallSize = quality === "low" ? 256 : 512;
    this.paving = makePavingSet(pavingSize);
    this.wall = makeWallSet(wallSize);

    // --- Lantai paving (46 x 26, pusat z=3) ---
    const floorGeom = new THREE.PlaneGeometry(46, 26);
    floorGeom.rotateX(-Math.PI * 0.5);
    this.paving.map.repeat.set(8, 4.5);
    this.paving.normalMap.repeat.set(8, 4.5);
    this.paving.roughnessMap.repeat.set(8, 4.5);
    this.floorMaterial = new THREE.MeshStandardMaterial({
      color: C7_FLOOR.clone(),
      map: this.paving.map,
      normalMap: this.paving.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: this.paving.roughnessMap,
      roughness: 1,
      metalness: 0.03,
      envMapIntensity: 0.55,
      transparent: true,
      depthWrite: true,
    });
    this.floorMesh = new THREE.Mesh(floorGeom, this.floorMaterial);
    this.floorMesh.name = "B7_Floor";
    this.floorMesh.position.set(0, 0, 3);
    this.floorMesh.renderOrder = 1;

    // --- Dinding plester (40 x 13, z=-3.4, menyatu ke latar di bagian atas) ---
    const wallGeom = new THREE.PlaneGeometry(40, 13);
    this.wall.map.repeat.set(8, 1);
    this.wall.normalMap.repeat.set(8, 1);
    this.wall.roughnessMap.repeat.set(8, 1);
    this.wallMaterial = new THREE.MeshStandardMaterial({
      color: C7_WALL.clone(),
      map: this.wall.map,
      normalMap: this.wall.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: this.wall.roughnessMap,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.3,
      transparent: true,
      depthWrite: false,
    });
    this.wallMesh = new THREE.Mesh(wallGeom, this.wallMaterial);
    this.wallMesh.name = "B7_Wall";
    this.wallMesh.position.set(0, 6.5, -3.4);
    this.wallMesh.renderOrder = 0;

    // --- Debu halus di udara sekitar tempat sampah ---
    const dustCount = quality === "low" ? 34 : quality === "medium" ? 62 : 96;
    this.motes = new DustMotes({
      count: dustCount,
      bounds: { minX: -5.5, maxX: 5.5, minY: 0.28, maxY: 4.3, minZ: -2.8, maxZ: 2.8 },
      color: "#DDF5EA",
      opacity: quality === "low" ? 0.26 : 0.34,
      sizeMin: 0.016,
      sizeMax: 0.052,
      seed: 7315,
    });
    this.motes.points.name = "B7_DustMotes";

    this.geometries.push(floorGeom, wallGeom);
    this.materials.push(this.floorMaterial, this.wallMaterial);
    this.group.add(this.wallMesh, this.floorMesh, this.motes.points);
    parent.add(this.group);
  }

  /** Campur warna lantai & dinding dari palet c7 (0) ke c8 (1). */
  setCue(mix: number): void {
    this.floorMaterial.color.lerpColors(C7_FLOOR, C8_FLOOR, mix);
    this.wallMaterial.color.lerpColors(C7_WALL, C8_WALL, mix);
  }

  update(time: number, camera: THREE.PerspectiveCamera, size: StageSize): void {
    const heightPx = size.h * size.dpr;
    const halfFov = THREE.MathUtils.degToRad(camera.fov) * 0.5;
    const scale = heightPx / (2 * Math.tan(halfFov));
    this.motes.update(time, scale);
  }

  reset(): void {
    this.group.visible = true;
    this.setCue(0);
    this.motes.update(0, 900);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.motes.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.paving.dispose();
    this.wall.dispose();
  }
}
