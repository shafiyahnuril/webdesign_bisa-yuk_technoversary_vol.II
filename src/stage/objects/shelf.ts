import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { QualityTier } from "../quality";
import { makeShopFloorSet } from "../textures/floor-shop";
import { makeShelfMetalSet, makeShelfWoodSet } from "../textures/shelf-wood";
import { makeShopWallSet } from "../textures/wall-shop";
import { DustMotes } from "./realism-dust";
import { clamp01, dataTexture, fbmField, smoothstep } from "./realism-pbr";

export const SHELF_SPECS = {
  width: 26,
  thickness: 0.12,
  depth: 1.4,
  y: 0.7,
  topY: 0.76,
  color: "#BFD2BE",
  legColor: "#2C3B40",
} as const;

const LEG_XS = [-10.8, 0, 10.8] as const;
const FLOOR_COLOR = "#98B0A3";
const WALL_COLOR = "#E4F6E8";
const BASEBOARD_COLOR = "#B5C8BA";

/**
 * Beri UV khusus pada plank: serat kayu memanjang sepanjang X (repeat 3,2),
 * sisi tebal memakai porsi tekstur yang lebih rapat, ujung memakai potongan pendek.
 */
function applyPlankUvs(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute("position");
  const nor = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  if (!pos || !nor || !uv) return;
  const halfW = SHELF_SPECS.width * 0.5;
  const halfT = SHELF_SPECS.thickness * 0.5;
  const halfD = SHELF_SPECS.depth * 0.5;
  const grainRepeats = 3.2;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i));
    const ny = Math.abs(nor.getY(i));
    const nz = Math.abs(nor.getZ(i));
    if (ny > 0.55) {
      // Atas/bawah: bidang lebar, serat sepanjang X.
      uv.setXY(
        i,
        ((x + halfW) / SHELF_SPECS.width) * grainRepeats,
        (z + halfD) / SHELF_SPECS.depth,
      );
    } else if (nx > 0.55 || nx >= nz) {
      // Ujung pendek kiri/kanan.
      uv.setXY(
        i,
        ((z + halfD) / SHELF_SPECS.depth) * 0.26 + 0.12,
        ((y + halfT) / SHELF_SPECS.thickness) * 0.55 + 0.2,
      );
    } else {
      // Sisi depan/belakang: pita tebal dengan serat memanjang.
      uv.setXY(
        i,
        ((x + halfW) / SHELF_SPECS.width) * grainRepeats,
        ((y + halfT) / SHELF_SPECS.thickness) * 0.3 + (z > 0 ? 0.08 : 0.46),
      );
    }
  }
  uv.needsUpdate = true;
}

function nonIndexedBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  const nonIndexed = g.toNonIndexed();
  g.dispose();
  return nonIndexed;
}

/** Rangka logam gelap: 3 kaki pipa kotak (2 tiang + rel kaki), apron memanjang, dan sekur belakang. */
function createShelfMetalGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const postH = 0.54;
  const postY = 0.33;
  const postZ = 0.5;
  for (const lx of LEG_XS) {
    // Dua tiang per kaki.
    parts.push(nonIndexedBox(0.12, postH, 0.12, lx, postY, postZ));
    parts.push(nonIndexedBox(0.12, postH, 0.12, lx, postY, -postZ));
    // Palang atas di bawah daun rak.
    parts.push(nonIndexedBox(0.12, 0.06, 1.18, lx, 0.6, 0));
    // Rel kaki membulat yang menapak lantai.
    const foot = new RoundedBoxGeometry(0.17, 0.075, 1.16, 1, 0.022);
    foot.translate(lx, 0.041, 0);
    parts.push(foot);
  }
  // Apron memanjang depan & belakang (di bawah plank).
  parts.push(nonIndexedBox(25.25, 0.09, 0.055, 0, 0.585, 0.56));
  parts.push(nonIndexedBox(25.25, 0.09, 0.055, 0, 0.585, -0.56));
  // Sekur horizontal belakang antar kaki.
  parts.push(nonIndexedBox(21.6, 0.06, 0.06, 0, 0.16, -0.5));

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error("Gagal menggabungkan rangka logam rak.");
  return merged;
}

/** Peta bayangan kontak & AO di bawah rak (satu bidang untuk seluruh rak). */
function createShelfShadowMap(size: number): {
  map: THREE.DataTexture;
  width: number;
  depth: number;
} {
  const widthPx = size;
  const heightPx = Math.max(32, size >> 2);
  const rectWidth = 26.8;
  const rectDepth = 2.9;
  const grain = fbmField({
    width: widthPx,
    height: heightPx,
    periodX: 8,
    periodY: 3,
    octaves: 3,
    seed: 2713,
  });
  const bytes = new Uint8Array(widthPx * heightPx * 4);

  for (let y = 0; y < heightPx; y++) {
    const v = (y + 0.5) / heightPx;
    // DataTexture row 0 = v 0; setelah rotateX(-90°) v 0 berada di sisi depan (+Z).
    const worldZ = -0.1 + (0.5 - v) * rectDepth;
    for (let x = 0; x < widthPx; x++) {
      const u = (x + 0.5) / widthPx;
      const worldX = 0.15 + (u - 0.5) * rectWidth;

      // Bayangan lembut di kolong rak (persegi panjang membulat x ±13, z ±0,7).
      const dx = Math.max(0, Math.abs(worldX - 0.1) - 12.85);
      const dz = Math.max(0, Math.abs(worldZ + 0.05) - 0.68);
      const under = (1 - smoothstep(0, 0.85, Math.hypot(dx, dz))) * 0.34;

      // Kontak kaki rak memanjang mengikuti rel kaki.
      let leg = 0;
      for (const lx of LEG_XS) {
        const ex = (worldX - lx) / 0.6;
        const ez = (worldZ - 0.04) / 0.98;
        const d = Math.hypot(ex, ez);
        leg = Math.max(leg, Math.pow(clamp01(1 - d), 2.2) * 0.42);
      }

      // Bayangan terlempar tipis ke kanan-belakang (cahaya dari kiri-depan-atas).
      const castDx = (worldX - 0.55) / 13.5;
      const castDz = (worldZ + 0.5) / 1.45;
      const cast = (1 - smoothstep(0.15, 1.0, Math.hypot(castDx, castDz))) * 0.16;

      const edgeFadeU = Math.min(1, Math.min(u, 1 - u) / 0.05);
      const edgeFadeV = Math.min(1, Math.min(v, 1 - v) / 0.16);
      const grainK = 0.88 + grain[y * widthPx + x]! * 0.24;
      const alpha = clamp01(Math.max(under * grainK, leg * grainK, cast) * edgeFadeU * edgeFadeV);

      const o = (y * widthPx + x) * 4;
      bytes[o] = 14;
      bytes[o + 1] = 29;
      bytes[o + 2] = 23;
      bytes[o + 3] = Math.round(alpha * 255);
    }
  }

  const map = dataTexture(bytes, widthPx, heightPx, {
    srgb: true,
    wrapX: false,
    wrapY: false,
    anisotropy: 2,
  });
  return { map, width: rectWidth, depth: rectDepth };
}

export class Shelf {
  readonly group = new THREE.Group();
  readonly plankMesh: THREE.Mesh;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textureSets: Array<{ dispose(): void }> = [];
  private readonly motes: DustMotes;
  private readonly shadowMap: THREE.DataTexture;
  private readonly dustTime = { value: 0 };
  private lastDustNow = 0;

  constructor(parent: THREE.Object3D, quality: QualityTier = "high") {
    this.group.name = "O-SHELF";

    const low = quality === "low";
    const texSize = low ? 128 : 512;
    const roomTexSize = low ? 128 : 256;
    const woodSet = makeShelfWoodSet(texSize);
    const metalSet = makeShelfMetalSet(low ? 128 : 256);
    const floorSet = makeShopFloorSet(roomTexSize);
    const wallSet = makeShopWallSet(roomTexSize);
    this.textureSets.push(woodSet, metalSet, floorSet, wallSet);

    // --- Plank kayu dicat sage (26 x 0.12 x 1.4) ---
    const plankGeom = new RoundedBoxGeometry(
      SHELF_SPECS.width,
      SHELF_SPECS.thickness,
      SHELF_SPECS.depth,
      3,
      0.035,
    );
    applyPlankUvs(plankGeom);
    const plankMat = new THREE.MeshStandardMaterial({
      color: SHELF_SPECS.color,
      map: woodSet.map,
      normalMap: woodSet.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: woodSet.roughnessMap,
      roughness: 1,
      metalness: 0.02,
      envMapIntensity: 0.6,
    });
    this.plankMesh = new THREE.Mesh(plankGeom, plankMat);
    this.plankMesh.name = "Shelf_Plank";
    this.plankMesh.position.set(0, SHELF_SPECS.y, 0);

    // --- Rangka logam gelap (satu mesh gabungan) ---
    const metalGeom = createShelfMetalGeometry();
    const legMat = new THREE.MeshStandardMaterial({
      color: SHELF_SPECS.legColor,
      normalMap: metalSet.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: metalSet.roughnessMap,
      roughness: 1,
      metalness: 0.74,
      envMapIntensity: 0.95,
    });
    const metalMesh = new THREE.Mesh(metalGeom, legMat);
    metalMesh.name = "Shelf_Frame";

    // --- Lantai toko: beton poles / teraso sage (70 x 42, pusat z=4) ---
    // Memakai MeshLambertMaterial + filter ringan agar bidang latar luas tidak menjenuhkan rasterisasi GPU.
    const floorGeom = new THREE.PlaneGeometry(70, 42);
    floorGeom.rotateX(-Math.PI * 0.5);
    floorSet.map.repeat.set(10, 6);
    floorSet.map.anisotropy = 1;
    floorSet.map.minFilter = THREE.LinearMipmapNearestFilter;
    const floorMat = new THREE.MeshLambertMaterial({
      color: FLOOR_COLOR,
      map: floorSet.map,
    });
    const floorMesh = new THREE.Mesh(floorGeom, floorMat);
    floorMesh.name = "B10_Floor";
    floorMesh.position.set(2, 0, 4);

    // --- Dinding plester kapur sage (60 x 4.5, z=-2.4; di atas y=4.5 alpha tekstur sudah 0) ---
    const wallVisibleRatio = 0.3;
    const wallHeight = 15 * wallVisibleRatio;
    const wallGeom = new THREE.PlaneGeometry(60, wallHeight);
    const wallUv = wallGeom.getAttribute("uv");
    if (wallUv) {
      for (let i = 0; i < wallUv.count; i++) {
        wallUv.setY(i, wallUv.getY(i) * wallVisibleRatio);
      }
      wallUv.needsUpdate = true;
    }
    wallSet.map.repeat.set(10, 1);
    wallSet.map.anisotropy = 1;
    wallSet.map.minFilter = THREE.LinearMipmapNearestFilter;
    // Dinding datar di z=-2,4 menerima cahaya arah merata; MeshBasicMaterial dengan warna terkalibrasi
    // mempertahankan rona plester yang sama tanpa membebani loop lampu per piksel di latar penuh.
    const wallMat = new THREE.MeshBasicMaterial({
      color: WALL_COLOR,
      map: wallSet.map,
      transparent: true,
      depthWrite: false,
    });
    const wallMesh = new THREE.Mesh(wallGeom, wallMat);
    wallMesh.name = "B10_Wall";
    wallMesh.position.set(2, wallHeight * 0.5, -2.4);
    wallMesh.renderOrder = 0;

    // --- Plint dinding tipis di pertemuan lantai-dinding ---
    const baseboardGeom = new THREE.BoxGeometry(60, 0.14, 0.045);
    const baseboardMat = new THREE.MeshStandardMaterial({
      color: BASEBOARD_COLOR,
      roughness: 0.58,
      metalness: 0.02,
      envMapIntensity: 0.45,
    });
    const baseboard = new THREE.Mesh(baseboardGeom, baseboardMat);
    baseboard.name = "B10_Baseboard";
    baseboard.position.set(2, 0.07, -2.372);

    // --- Bayangan kontak & AO di bawah rak ---
    const shadow = createShelfShadowMap(low ? 256 : 512);
    this.shadowMap = shadow.map;
    const shadowGeom = new THREE.PlaneGeometry(shadow.width, shadow.depth);
    shadowGeom.rotateX(-Math.PI * 0.5);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      map: shadow.map,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      toneMapped: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
    shadowMesh.name = "Shelf_ContactShadow";
    shadowMesh.position.set(0.15, 0.006, -0.1);
    shadowMesh.renderOrder = 1;

    // --- Debu halus toko (waktu otomatis lewat onBeforeRender; b10 tidak memanggil update) ---
    const dustCount = low ? 32 : quality === "medium" ? 58 : 86;
    this.motes = new DustMotes({
      count: dustCount,
      bounds: { minX: -13.5, maxX: 20, minY: 0.32, maxY: 5.4, minZ: -2.1, maxZ: 2.6 },
      color: "#F2FAF1",
      opacity: low ? 0.18 : 0.24,
      sizeMin: 0.02,
      sizeMax: 0.062,
      seed: 9411,
    });
    this.motes.points.name = "B10_DustMotes";
    this.motes.points.onBeforeRender = (renderer, _scene, camera) => {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      const dt = Math.min(0.1, Math.max(0, (now - this.lastDustNow) / 1000));
      this.lastDustNow = now;
      const reduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reduced) this.dustTime.value += dt;
      const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 35;
      const heightPx =
        renderer.domElement?.height ||
        Math.max(1, (camera as THREE.PerspectiveCamera).aspect * 900);
      const scale = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fov) * 0.5));
      this.motes.update(this.dustTime.value, scale);
    };
    this.lastDustNow = typeof performance !== "undefined" ? performance.now() : Date.now();

    this.geometries.push(plankGeom, metalGeom, floorGeom, wallGeom, baseboardGeom, shadowGeom);
    this.materials.push(plankMat, legMat, floorMat, wallMat, baseboardMat, shadowMat);

    this.group.add(
      wallMesh,
      baseboard,
      floorMesh,
      shadowMesh,
      metalMesh,
      this.plankMesh,
      this.motes.points,
    );
    parent.add(this.group);
  }

  reset(): void {
    this.group.visible = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.motes.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const s of this.textureSets) s.dispose();
    this.shadowMap.dispose();
  }
}
