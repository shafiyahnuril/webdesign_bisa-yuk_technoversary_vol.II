import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { QualityTier } from "../quality";
import { makeBinDetailMaps } from "../textures/bins-details";
import { makeBinPlasticSet } from "../textures/bins-plastic";
import { makeBinLabel, type BinLabel } from "../textures/label";
import { degToRad } from "../util/math";

export interface BinSpec {
  readonly kind: BinLabel;
  readonly x: number;
  readonly bodyColor: string;
  readonly lidColor: string;
}

export const BIN_DIMENSIONS = {
  width: 1.5,
  height: 2.4,
  depth: 1.2,
  radius: 0.08,
  lidWidth: 1.56,
  lidHeight: 0.14,
  lidDepth: 1.26,
  labelWidth: 1.1,
  labelHeight: 0.28,
  openAngleRad: -degToRad(70),
} as const;

export const BIN_SPECS: Record<BinLabel, BinSpec> = {
  PLASTIK: { kind: "PLASTIK", x: -2.0, bodyColor: "#1F746D", lidColor: "#78CCB4" },
  KERTAS: { kind: "KERTAS", x: -0.1, bodyColor: "#236080", lidColor: "#6BA8C9" },
  ORGANIK: { kind: "ORGANIK", x: 1.8, bodyColor: "#266E4F", lidColor: "#7CC48F" },
};

const BIN_ORDER: readonly BinLabel[] = ["PLASTIK", "KERTAS", "ORGANIK"];

export interface BinInstance {
  readonly kind: BinLabel;
  readonly root: THREE.Group;
  readonly bodyMesh: THREE.Mesh;
  readonly lidPivot: THREE.Group;
  readonly lidMesh: THREE.Mesh;
  readonly labelMesh: THREE.Mesh;
}

type Rgb = readonly [number, number, number];

const LIGHT: Rgb = [1, 1, 1];
const CAVITY: Rgb = [0.05, 0.08, 0.09];

interface LoftRing {
  readonly y: number;
  readonly sx: number;
  readonly sz: number;
  readonly tint?: Rgb;
}

interface LoftOptions {
  readonly halfX: number;
  readonly halfZ: number;
  readonly cornerRadius: number;
  readonly cornerSteps: number;
  readonly rings: readonly LoftRing[];
  readonly vSpan: number;
  readonly uStart?: number;
  readonly uEnd?: number;
  readonly capBottom?: boolean;
  readonly capTop?: boolean;
  readonly capRegion?: {
    readonly u0: number;
    readonly u1: number;
    readonly v0: number;
    readonly v1: number;
  };
}

/**
 * Bangun geometri "loft" berpenampang persegi-panjang membulat dengan UV melingkar
 * (u mengelilingi keliling, v naik mengikuti tinggi) dan warna vertex untuk rongga gelap.
 */
function createLoftGeometry(options: LoftOptions): THREE.BufferGeometry {
  const {
    halfX,
    halfZ,
    cornerRadius,
    cornerSteps,
    rings,
    vSpan,
    uStart = 0,
    uEnd = 1,
    capBottom = false,
    capTop = false,
    capRegion,
  } = options;

  // Titik penampang mulai dari tengah sisi belakang (x=0, z=-halfZ) lalu memutar.
  const section: Array<{ x: number; z: number }> = [];
  const r = cornerRadius;
  const hx = halfX;
  const hz = halfZ;
  section.push({ x: 0, z: -hz });
  const addArc = (cx: number, cz: number, start: number, end: number) => {
    for (let k = 0; k <= cornerSteps; k++) {
      const a = start + ((end - start) * k) / cornerSteps;
      section.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r });
    }
  };
  addArc(hx - r, -hz + r, -Math.PI / 2, 0); // kanan-belakang
  addArc(hx - r, hz - r, 0, Math.PI / 2); // kanan-depan
  addArc(-hx + r, hz - r, Math.PI / 2, Math.PI); // kiri-depan
  addArc(-hx + r, -hz + r, Math.PI, Math.PI * 1.5); // kiri-belakang

  const n = section.length;
  // Fraksi u berdasarkan panjang busur agar tekstur tidak melar di sudut.
  const uFrac: number[] = [0];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = section[i]!;
    const b = section[(i + 1) % n]!;
    total += Math.hypot(b.x - a.x, b.z - a.z);
    uFrac.push(total);
  }
  for (let i = 0; i <= n; i++) uFrac[i] = uFrac[i]! / (total || 1);

  const ringCount = rings.length;
  const vertsPerRing = n + 1;
  const sideVertexCount = ringCount * vertsPerRing;
  const capCount = (capBottom ? 1 : 0) + (capTop ? 1 : 0);
  const totalVerts = sideVertexCount + capCount * (n + 1);

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const indices: number[] = [];

  let cursor = 0;
  for (let j = 0; j < ringCount; j++) {
    const ring = rings[j]!;
    const tint = ring.tint ?? LIGHT;
    for (let i = 0; i <= n; i++) {
      const p = section[i % n]!;
      const x = p.x * ring.sx;
      const z = p.z * ring.sz;
      positions[cursor * 3] = x;
      positions[cursor * 3 + 1] = ring.y;
      positions[cursor * 3 + 2] = z;
      uvs[cursor * 2] = uStart + uFrac[i]! * (uEnd - uStart);
      uvs[cursor * 2 + 1] = ring.y / vSpan;
      colors[cursor * 3] = tint[0];
      colors[cursor * 3 + 1] = tint[1];
      colors[cursor * 3 + 2] = tint[2];
      cursor++;
    }
  }

  for (let j = 0; j < ringCount - 1; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * vertsPerRing + i;
      const b = a + 1;
      const c = a + vertsPerRing;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const addCap = (ring: LoftRing, isTop: boolean) => {
    const tint = ring.tint ?? LIGHT;
    const base = cursor;
    const centers = capRegion ?? { u0: 0, u1: 1, v0: 0, v1: 1 };
    const extendX = halfX * ring.sx;
    const extendZ = halfZ * ring.sz;
    for (let i = 0; i <= n; i++) {
      const p = section[i % n]!;
      const x = p.x * ring.sx;
      const z = p.z * ring.sz;
      positions[cursor * 3] = x;
      positions[cursor * 3 + 1] = ring.y;
      positions[cursor * 3 + 2] = z;
      uvs[cursor * 2] =
        centers.u0 +
        (x / extendX) * 0.5 * (centers.u1 - centers.u0) +
        0.5 * (centers.u1 - centers.u0);
      uvs[cursor * 2 + 1] =
        centers.v0 +
        (z / extendZ) * 0.5 * (centers.v1 - centers.v0) +
        0.5 * (centers.v1 - centers.v0);
      colors[cursor * 3] = tint[0];
      colors[cursor * 3 + 1] = tint[1];
      colors[cursor * 3 + 2] = tint[2];
      cursor++;
    }
    const centerIndex = cursor;
    positions[cursor * 3] = 0;
    positions[cursor * 3 + 1] = ring.y;
    positions[cursor * 3 + 2] = 0;
    uvs[cursor * 2] = centers.u0 + 0.5 * (centers.u1 - centers.u0);
    uvs[cursor * 2 + 1] = centers.v0 + 0.5 * (centers.v1 - centers.v0);
    colors[cursor * 3] = tint[0];
    colors[cursor * 3 + 1] = tint[1];
    colors[cursor * 3 + 2] = tint[2];
    cursor++;
    for (let i = 0; i < n; i++) {
      const p0 = base + i;
      const p1 = base + i + 1;
      if (isTop) indices.push(centerIndex, p1, p0);
      else indices.push(centerIndex, p0, p1);
    }
  };

  if (capBottom) addCap(rings[0]!, false);
  if (capTop) addCap(rings[ringCount - 1]!, true);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Ratakan normal di kolom jahitan (u=0/1) agar sambungan belakang tidak bergaris.
  const normals = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  for (let j = 0; j < ringCount; j++) {
    const first = j * vertsPerRing;
    const last = first + n;
    v0.fromBufferAttribute(normals, first);
    v1.fromBufferAttribute(normals, last);
    v0.add(v1).normalize();
    normals.setXYZ(first, v0.x, v0.y, v0.z);
    normals.setXYZ(last, v0.x, v0.y, v0.z);
  }
  normals.needsUpdate = true;
  return geometry;
}

function createBodyGeometry(): THREE.BufferGeometry {
  const rings: LoftRing[] = [
    { y: 0.075, sx: 0.94, sz: 0.94 },
    { y: 0.12, sx: 0.975, sz: 0.975 },
    { y: 0.26, sx: 0.986, sz: 0.986 },
    { y: 0.44, sx: 0.989, sz: 0.989 },
    { y: 0.49, sx: 1.007, sz: 1.007 }, // rusuk penguat 1
    { y: 0.545, sx: 0.99, sz: 0.99 },
    { y: 0.96, sx: 0.993, sz: 0.993 },
    { y: 1.015, sx: 1.01, sz: 1.01 }, // rusuk 2
    { y: 1.07, sx: 0.995, sz: 0.995 },
    { y: 1.52, sx: 0.998, sz: 0.998 },
    { y: 1.575, sx: 1.012, sz: 1.012 }, // rusuk 3
    { y: 1.63, sx: 0.998, sz: 0.998 },
    { y: 2.08, sx: 1.0, sz: 1.0 },
    { y: 2.25, sx: 1.008, sz: 1.008 },
    { y: 2.325, sx: 1.016, sz: 1.016 },
    { y: 2.362, sx: 1.016, sz: 1.016 },
    { y: 2.39, sx: 0.992, sz: 0.992 },
    { y: 2.392, sx: 0.9, sz: 0.9 }, // bibir atas masuk
    { y: 2.36, sx: 0.892, sz: 0.892, tint: CAVITY },
    { y: 2.0, sx: 0.878, sz: 0.878, tint: CAVITY },
    { y: 1.72, sx: 0.872, sz: 0.872, tint: CAVITY },
  ];
  return createLoftGeometry({
    halfX: BIN_DIMENSIONS.width * 0.5,
    halfZ: BIN_DIMENSIONS.depth * 0.5,
    cornerRadius: 0.1,
    cornerSteps: 2,
    rings,
    vSpan: BIN_DIMENSIONS.height,
    capBottom: true,
    capTop: true,
  });
}

function createLidGeometry(): THREE.BufferGeometry {
  const rings: LoftRing[] = [
    { y: 0.008, sx: 0.972, sz: 0.966 },
    { y: 0.03, sx: 0.992, sz: 0.99 },
    { y: 0.054, sx: 1.0, sz: 1.0 },
    { y: 0.104, sx: 1.0, sz: 1.0 },
    { y: 0.126, sx: 0.992, sz: 0.99 },
    { y: 0.142, sx: 0.966, sz: 0.958 },
  ];
  return createLoftGeometry({
    halfX: BIN_DIMENSIONS.lidWidth * 0.5,
    halfZ: BIN_DIMENSIONS.lidDepth * 0.5,
    cornerRadius: 0.105,
    cornerSteps: 2,
    rings,
    vSpan: BIN_DIMENSIONS.lidHeight,
    uStart: 0.5,
    uEnd: 1,
    capBottom: true,
    capTop: true,
    capRegion: { u0: 0.03, u1: 0.47, v0: 0.04, v1: 0.96 },
  });
}

/** Pelat label timbul berbentuk persegi-panjang membulat (ShapeGeometry dengan UV 0..1). */
function createPlateGeometry(width: number, height: number, radius: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + radius, -hh);
  shape.lineTo(hw - radius, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + radius);
  shape.lineTo(hw, hh - radius);
  shape.quadraticCurveTo(hw, hh, hw - radius, hh);
  shape.lineTo(-hw + radius, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - radius);
  shape.lineTo(-hw, -hh + radius);
  shape.quadraticCurveTo(-hw, -hh, -hw + radius, -hh);
  const geometry = new THREE.ShapeGeometry(shape, 2);
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + hw) / width, (pos.getY(i) + hh) / height);
  }
  uv.needsUpdate = true;
  return geometry;
}

/** Pastikan semua bagian punya atribut warna (putih) agar bisa digabung dengan loft berwarna. */
function withColor(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geometry.getAttribute("color")) {
    const count = geometry.getAttribute("position").count;
    const colors = new Float32Array(count * 3).fill(1);
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }
  return geometry;
}

/** Rangkaian trim gelap statis per tempat sampah: pita gasket, plinth, dan pedal. */
function createStaticTrimGeometry(): THREE.BufferGeometry {
  const gasket = createLoftGeometry({
    halfX: BIN_DIMENSIONS.width * 0.5,
    halfZ: BIN_DIMENSIONS.depth * 0.5,
    cornerRadius: 0.1,
    cornerSteps: 2,
    rings: [
      { y: 2.3, sx: 1.03, sz: 1.03, tint: LIGHT },
      { y: 2.398, sx: 1.03, sz: 1.03, tint: LIGHT },
    ],
    vSpan: 0.1,
  });
  const plinth = createLoftGeometry({
    halfX: BIN_DIMENSIONS.width * 0.5,
    halfZ: BIN_DIMENSIONS.depth * 0.5,
    cornerRadius: 0.1,
    cornerSteps: 2,
    rings: [
      { y: 0.0, sx: 0.952, sz: 0.952, tint: LIGHT },
      { y: 0.072, sx: 0.952, sz: 0.952, tint: LIGHT },
    ],
    vSpan: 0.08,
    capBottom: true,
  });

  const pedal = new THREE.BoxGeometry(0.46, 0.055, 0.18);
  pedal.rotateX(-0.16);
  pedal.translate(0, 0.055, BIN_DIMENSIONS.depth * 0.5 + 0.11);
  const lever = new THREE.BoxGeometry(0.17, 0.055, 0.12);
  lever.translate(0, 0.05, BIN_DIMENSIONS.depth * 0.5 + 0.015);

  const parts = [gasket, plinth, pedal, lever].map(withColor);
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error("Gagal menggabungkan trim tempat sampah.");
  return merged;
}

/** Trim gelap yang ikut berputar bersama tutup: pegangan atas, dua barel engsel, dan pin. */
function createLidTrimGeometry(): THREE.BufferGeometry {
  // Koordinat lokal sama dengan pusat tutup (lidMesh dan lidTrim berbagi offset yang sama).
  const handleZ = -0.44;
  const handleBar = new THREE.BoxGeometry(0.52, 0.04, 0.095);
  handleBar.translate(0, BIN_DIMENSIONS.lidHeight + 0.048, handleZ);
  const mountL = new THREE.BoxGeometry(0.07, 0.032, 0.082);
  mountL.translate(-0.17, BIN_DIMENSIONS.lidHeight + 0.016, handleZ);
  const mountR = mountL.clone();
  mountR.translate(0.34, 0, 0);

  const hingeZ = -BIN_DIMENSIONS.lidDepth * 0.5 + 0.02;
  const barrel = new THREE.CylinderGeometry(0.045, 0.045, 0.19, 8);
  barrel.rotateZ(Math.PI / 2);
  const barrelL = barrel.clone();
  barrelL.translate(-0.34, 0.02, hingeZ);
  const barrelR = barrel.clone();
  barrelR.translate(0.34, 0.02, hingeZ);
  const pin = new THREE.CylinderGeometry(0.016, 0.016, 1.02, 6);
  pin.rotateZ(Math.PI / 2);
  pin.translate(0, 0.02, hingeZ);

  const parts = [handleBar, mountL, mountR, barrelL, barrelR, pin];
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  barrel.dispose();
  if (!merged) throw new Error("Gagal menggabungkan trim tutup tempat sampah.");
  return merged;
}

export class Bins {
  readonly group = new THREE.Group();

  private readonly instances: Record<BinLabel, BinInstance>;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(parent: THREE.Object3D, quality: QualityTier = "high") {
    this.group.name = "O-BINS";
    const size = quality === "low" ? 128 : 256;

    const specs = BIN_ORDER.map((kind) => BIN_SPECS[kind]);
    const plastic = makeBinPlasticSet(specs, size);
    const detail = makeBinDetailMaps(
      specs.map((s) => s.x),
      size,
    );
    this.disposables.push(plastic, detail);
    this.textures.push(detail.shadowMap);

    const bodyGeom = createBodyGeometry();
    const lidGeom = createLidGeometry();
    const staticTrimGeom = createStaticTrimGeometry();
    const lidTrimGeom = createLidTrimGeometry();
    const plateGeom = createPlateGeometry(1.24, 0.38, 0.055);
    const labelGeom = new THREE.PlaneGeometry(
      BIN_DIMENSIONS.labelWidth,
      BIN_DIMENSIONS.labelHeight,
    );
    const shadowGeom = new THREE.PlaneGeometry(detail.shadowRect.width, detail.shadowRect.depth);
    shadowGeom.rotateX(-Math.PI * 0.5);
    this.geometries.push(
      bodyGeom,
      lidGeom,
      staticTrimGeom,
      lidTrimGeom,
      plateGeom,
      labelGeom,
      shadowGeom,
    );

    const trimMat = new THREE.MeshStandardMaterial({
      color: "#1A272D",
      normalMap: detail.trimNormal,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: detail.trimRough,
      roughness: 1,
      metalness: 0.55,
      envMapIntensity: 1.15,
    });
    const plateMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: detail.plateMap,
      normalMap: detail.plateNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.5,
      metalness: 0.02,
      envMapIntensity: 0.9,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      color: "#ffffff",
      map: detail.shadowMap,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      toneMapped: false,
    });
    this.materials.push(trimMat, plateMat, shadowMat);

    const buildOne = (spec: BinSpec): BinInstance => {
      const root = new THREE.Group();
      root.name = `Bin_${spec.kind}`;
      root.position.set(spec.x, 0, 0);

      const bodyMat = new THREE.MeshStandardMaterial({
        color: "#ffffff",
        map: plastic.bodyMaps[spec.kind] ?? null,
        normalMap: plastic.bodyNormal,
        normalScale: new THREE.Vector2(1, 1),
        roughnessMap: plastic.bodyRough,
        roughness: 1,
        metalness: 0.04,
        envMapIntensity: 0.95,
        vertexColors: true,
      });
      const lidMat = new THREE.MeshStandardMaterial({
        color: "#ffffff",
        map: plastic.lidMaps[spec.kind] ?? null,
        normalMap: plastic.lidNormal,
        normalScale: new THREE.Vector2(1, 1),
        roughnessMap: plastic.lidRough,
        roughness: 1,
        metalness: 0.05,
        envMapIntensity: 1.05,
      });
      const labelTex = makeBinLabel(spec.kind);
      const labelMat = new THREE.MeshStandardMaterial({
        color: "#ffffff",
        map: labelTex,
        roughness: 0.52,
        metalness: 0.02,
        envMapIntensity: 0.8,
      });
      this.materials.push(bodyMat, lidMat, labelMat);
      this.textures.push(labelTex);

      const bodyMesh = new THREE.Mesh(bodyGeom, bodyMat);
      bodyMesh.name = `BinBody_${spec.kind}`;
      const staticTrim = new THREE.Mesh(staticTrimGeom, trimMat);
      staticTrim.name = `BinTrim_${spec.kind}`;

      const plate = new THREE.Mesh(plateGeom, plateMat);
      plate.position.set(0, 1.45, BIN_DIMENSIONS.depth * 0.5 + 0.013);

      const labelMesh = new THREE.Mesh(labelGeom, labelMat);
      labelMesh.position.set(0, 1.45, BIN_DIMENSIONS.depth * 0.5 + 0.02);

      // Engsel di tepi belakang (-Z); tutup berayun ke atas-depan saat dibuka.
      const lidPivot = new THREE.Group();
      lidPivot.name = `BinLidPivot_${spec.kind}`;
      lidPivot.position.set(0, BIN_DIMENSIONS.height, -BIN_DIMENSIONS.lidDepth * 0.5);

      const lidMesh = new THREE.Mesh(lidGeom, lidMat);
      lidMesh.name = `BinLid_${spec.kind}`;
      lidMesh.position.set(0, 0, BIN_DIMENSIONS.lidDepth * 0.5);
      const lidTrim = new THREE.Mesh(lidTrimGeom, trimMat);
      lidTrim.position.copy(lidMesh.position);
      lidPivot.add(lidMesh, lidTrim);

      root.add(bodyMesh, staticTrim, plate, labelMesh, lidPivot);
      this.group.add(root);

      return { kind: spec.kind, root, bodyMesh, lidPivot, lidMesh, labelMesh };
    };

    this.instances = {
      PLASTIK: buildOne(BIN_SPECS.PLASTIK),
      KERTAS: buildOne(BIN_SPECS.KERTAS),
      ORGANIK: buildOne(BIN_SPECS.ORGANIK),
    };

    // Satu bidang bayangan kontak untuk ketiga tempat sampah (hemat draw call).
    const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
    shadowMesh.name = "BinContactShadows";
    shadowMesh.position.set(detail.shadowRect.centerX, 0.004, detail.shadowRect.centerZ);
    shadowMesh.renderOrder = 2;
    this.group.add(shadowMesh);

    parent.add(this.group);
    this.reset();
  }

  getBin(kind: BinLabel): BinInstance {
    return this.instances[kind];
  }

  setLidOpen(kind: BinLabel, open01: number): void {
    this.instances[kind].lidPivot.rotation.x = BIN_DIMENSIONS.openAngleRad * clamp01(open01);
  }

  setOffsetY(y: number): void {
    this.group.position.y = y;
  }

  reset(): void {
    this.group.visible = true;
    this.group.position.set(0, 0, 0);
    this.setLidOpen("PLASTIK", 0);
    this.setLidOpen("KERTAS", 0);
    this.setLidOpen("ORGANIK", 0);
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    for (const d of this.disposables) d.dispose();
  }
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
