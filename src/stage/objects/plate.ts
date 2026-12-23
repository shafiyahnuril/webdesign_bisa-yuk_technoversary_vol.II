import * as THREE from "three";
import { makeContactShadow } from "../textures/canvas-assets";
import {
  makeBrushedSteelPbrSet,
  makeCeramicPlatePbrSet,
  makeDarkWoodTablePbrSet,
  makeRealisticSalmonPbrSet,
  makeSalmonSkinPbrSet,
  type PlateFoodPbrMaps,
} from "../textures/plate-food-textures";
import { disposeObject } from "../util/dispose";
import { clamp01 } from "../util/math";
import {
  createCeramicPlateGeometry,
  createForkGeometries,
  createKnifeGeometries,
  createSalmonFilletGeometry,
  createSalmonSkinGeometry,
} from "./realism-plate";

/**
 * Set adegan top-down piring Bab 6 (O-PLATE):
 * piring keramik stoneware berglasir dengan pantulan clearcoat, filet salmon loin bermarmer
 * dengan alur myomere 3D + kilau lembap + alas kulit panggang renyah, garpu & pisau baja sikat
 * berkontur ergonomis, bayangan kontak lembut, serta meja kayu gelap bertekstur papan.
 */
export class PlateSet {
  readonly group = new THREE.Group();
  readonly plateRoot = new THREE.Group();
  readonly plateMesh: THREE.Mesh;
  readonly filletMesh: THREE.Mesh;
  readonly forkGroup = new THREE.Group();
  readonly knifeMesh: THREE.Mesh;
  readonly tableMesh: THREE.Mesh;

  private readonly plateMat: THREE.MeshPhysicalMaterial;
  private readonly filletMat: THREE.MeshPhysicalMaterial;
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly cutleryMat: THREE.MeshStandardMaterial;
  private readonly handleMat: THREE.MeshStandardMaterial;
  private readonly tableMat: THREE.MeshStandardMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly textureSets: PlateFoodPbrMaps[] = [];
  private readonly contactShadowTex: THREE.CanvasTexture | null;

  constructor(parent: THREE.Object3D) {
    this.group.name = "O-PLATE-SET";
    this.plateRoot.name = "O-PLATE-ROOT";
    parent.add(this.group);

    // 1. Piring keramik stoneware berglasir (diameter luar tepat 3.20) dengan clearcoat pantulan kaca
    const plateGeom = createCeramicPlateGeometry();
    const ceramicSet = makeCeramicPlatePbrSet(256);
    this.textureSets.push(ceramicSet);
    this.plateMat = new THREE.MeshPhysicalMaterial({
      color: "#F4F1EA",
      map: ceramicSet.map,
      normalMap: ceramicSet.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: ceramicSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
      reflectivity: 0.72,
      envMapIntensity: 1.15,
      transparent: true,
      opacity: 1,
    });
    this.plateMesh = new THREE.Mesh(plateGeom, this.plateMat);
    this.plateMesh.name = "O-PLATE-DISH";
    this.plateMesh.renderOrder = 1;

    // 2. Filet salmon loin bermarmer dengan alur myomere 3D, serat daging basah, & kilau clearcoat
    const filletGeom = createSalmonFilletGeometry();
    const filletSet = makeRealisticSalmonPbrSet(384);
    this.textureSets.push(filletSet);
    this.filletMat = new THREE.MeshPhysicalMaterial({
      color: "#FFFFFF",
      map: filletSet.map,
      normalMap: filletSet.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: filletSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.01,
      clearcoat: 0.48,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.95,
      emissive: "#6A8EB0",
      emissiveIntensity: 0,
      transparent: true,
      opacity: 1,
    });
    this.filletMesh = new THREE.Mesh(filletGeom, this.filletMat);
    this.filletMesh.name = "O-PLATE-FILLET";
    this.filletMesh.position.set(0, 0.082, 0);
    this.filletMesh.rotation.y = 0.07;
    this.filletMesh.renderOrder = 2;

    // Alas kulit salmon panggang renyah bertekstur sisik halus
    const skinGeom = createSalmonSkinGeometry();
    const skinSet = makeSalmonSkinPbrSet(192);
    this.textureSets.push(skinSet);
    this.skinMat = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      map: skinSet.map,
      normalMap: skinSet.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: skinSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.08,
      envMapIntensity: 0.65,
      transparent: true,
      opacity: 1,
    });
    const skinMesh = new THREE.Mesh(skinGeom, this.skinMat);
    skinMesh.name = "O-PLATE-FILLET-SKIN";
    skinMesh.position.set(0, 0.055, 0);
    skinMesh.rotation.y = 0.07;
    skinMesh.renderOrder = 2;

    // 3. Garpu (kanan) & Pisau (kiri): baja tahan karat sikat (brushed steel) berkontur ergonomis
    const metalSet = makeBrushedSteelPbrSet(256);
    this.textureSets.push(metalSet);
    this.cutleryMat = new THREE.MeshStandardMaterial({
      color: "#BCC8D6",
      map: metalSet.map,
      normalMap: metalSet.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: metalSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.88,
      envMapIntensity: 1.45,
      transparent: true,
      opacity: 1,
    });
    this.handleMat = new THREE.MeshStandardMaterial({
      color: "#525F6E",
      map: metalSet.map,
      normalMap: metalSet.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: metalSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.62,
      envMapIntensity: 1.05,
      transparent: true,
      opacity: 1,
    });

    const forkGeoms = createForkGeometries();
    this.forkGroup.name = "O-PLATE-FORK";
    const forkSteel = new THREE.Mesh(forkGeoms.steel, this.cutleryMat);
    forkSteel.name = "O-PLATE-FORK-STEEL";
    forkSteel.renderOrder = 1;
    const forkHandle = new THREE.Mesh(forkGeoms.handle, this.handleMat);
    forkHandle.name = "O-PLATE-FORK-HANDLE";
    forkHandle.renderOrder = 1;
    this.forkGroup.add(forkSteel, forkHandle);
    this.forkGroup.position.set(2.04, 0.012, 0.02);
    this.forkGroup.rotation.y = -0.02;

    const knifeGeoms = createKnifeGeometries();
    this.knifeMesh = new THREE.Mesh(knifeGeoms.blade, this.cutleryMat);
    this.knifeMesh.name = "O-PLATE-KNIFE";
    this.knifeMesh.position.set(-2.04, 0.012, 0.02);
    this.knifeMesh.rotation.y = 0.018;
    this.knifeMesh.renderOrder = 1;

    const knifeHandle = new THREE.Mesh(knifeGeoms.handle, this.handleMat);
    knifeHandle.name = "O-PLATE-KNIFE-HANDLE";
    knifeHandle.position.set(-2.04, 0.012, 0.02);
    knifeHandle.rotation.y = 0.018;
    knifeHandle.renderOrder = 1;

    // 4. Bayangan kontak lembut di bawah piring pada meja kayu gelap
    this.contactShadowTex = typeof document !== "undefined" ? makeContactShadow() : null;
    const shadowGeom = new THREE.PlaneGeometry(3.92, 3.92);
    shadowGeom.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: "#02050B",
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeom, this.shadowMat);
    shadowMesh.name = "O-PLATE-SHADOW";
    shadowMesh.position.set(0.09, 0.002, 0.07);
    shadowMesh.renderOrder = 0;

    this.plateRoot.add(
      shadowMesh,
      this.plateMesh,
      skinMesh,
      this.filletMesh,
      this.forkGroup,
      this.knifeMesh,
      knifeHandle,
    );

    // 5. Meja kayu gelap bertekstur papan & serat pori (depthWrite: false agar tidak memotong piring saat naik)
    const woodSet = makeDarkWoodTablePbrSet(384);
    this.textureSets.push(woodSet);
    const tableGeom = new THREE.PlaneGeometry(20, 20);
    tableGeom.rotateX(-Math.PI / 2);
    this.tableMat = new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      map: woodSet.map,
      normalMap: woodSet.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: woodSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.55,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    });
    this.tableMesh = new THREE.Mesh(tableGeom, this.tableMat);
    this.tableMesh.name = "O-PLATE-TABLE";
    this.tableMesh.position.set(0, -0.02, 0);
    this.tableMesh.renderOrder = -1;

    this.group.add(this.tableMesh, this.plateRoot);
  }

  setFilletGlow(intensity: number): void {
    this.filletMat.emissiveIntensity = clamp01(intensity) * 0.22;
  }

  setTableOpacity(opacity: number): void {
    const o = clamp01(opacity);
    this.tableMat.opacity = o;
    this.tableMesh.visible = o > 0.002;
  }

  setOpacity(opacity: number): void {
    const a = clamp01(opacity);
    this.plateMat.opacity = a;
    this.filletMat.opacity = a;
    this.skinMat.opacity = a;
    this.cutleryMat.opacity = a;
    this.handleMat.opacity = a;
    this.shadowMat.opacity = a * 0.68;
    this.tableMat.opacity = a;
    this.tableMesh.visible = a > 0.002;
    this.group.visible = a > 0.002;
  }

  dispose(): void {
    this.group.removeFromParent();
    disposeObject(this.group);
    for (const set of this.textureSets) set.dispose();
    this.contactShadowTex?.dispose();
  }
}
