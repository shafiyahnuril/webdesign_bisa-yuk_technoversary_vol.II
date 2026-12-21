import * as THREE from "three";
import { createRng } from "../util/rng";

/**
 * Tiang pancang kayu meruncing dengan ketidakteraturan organik, sedikit lengkung alami,
 * dan puncak kayu sedikit termiring/aus.
 */
export function createWeatheredPileGeometry(): THREE.BufferGeometry {
  const geom = new THREE.CylinderGeometry(0.105, 0.148, 4.0, 12, 6, false);
  const pos = geom.getAttribute("position");
  const rng = createRng(9201);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);

    // Fluting/ketidakteraturan batang kayu alami (bukan silinder sempurna)
    const wobble =
      1 +
      0.032 * Math.sin(y * 2.6 + a * 2.0) +
      0.022 * Math.cos(a * 5.0 - y * 1.4) +
      (rng() - 0.5) * 0.012;
    const bendX = Math.sin((y + 2.0) * 0.85) * 0.014;
    const bendZ = Math.cos((y + 2.0) * 0.72) * 0.01;
    // Puncak tiang sedikit aus/miring
    const topWear = y > 1.95 ? x * 0.06 + z * 0.04 : 0;

    pos.setXYZ(i, x * wobble + bendX, y + topWear, z * wobble + bendZ);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Satu papan dek kayu ukuran satuan (1 x 1 x 1, diskalakan per-instance) dengan sedikit
 * kelengkungan memanjang (sag), tepi agak tergerus, dan permukaan atas sedikit aus.
 */
export function createWeatheredPlankGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(1, 1, 1, 2, 1, 5);
  const pos = geom.getAttribute("position");
  const rng = createRng(9217);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);

    // Sedikit melengkung turun di tengah bentang (sag) + camber halus tepi papan
    const sag = -0.11 * (1 - 4 * z * z);
    const edgeDrop = y > 0 ? -0.08 * (4 * x * x) : 0;
    const edgeWear = (rng() - 0.5) * 0.025;
    x += edgeWear * (Math.abs(x) > 0.4 ? 1 : 0.3);
    y += sag + edgeDrop + (rng() - 0.5) * 0.02;

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/** Balok silang atau papan tepi kayu berukuran satuan dengan sedikit keausan sudut. */
export function createWeatheredBeamGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(1, 1, 1, 3, 1, 1);
  const pos = geom.getAttribute("position");
  const rng = createRng(9229);
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + (rng() - 0.5) * 0.012,
      pos.getY(i) + (rng() - 0.5) * 0.03,
      pos.getZ(i) + (rng() - 0.5) * 0.02,
    );
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/** Cangkang teritip berbentuk kerucut vulkanik berlekuk (tanpa alas bawah yang tersembunyi). */
export function createBarnacleGeometry(): THREE.BufferGeometry {
  const geom = new THREE.CylinderGeometry(0.36, 1.0, 0.72, 5, 1, true);
  const pos = geom.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    // Rusuk vertikal cangkang kapur
    const rib = 1 + 0.14 * Math.sin(a * 5);
    pos.setXYZ(i, x * rib, y, z * rib);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Gulungan tali tambat 2,5 lilitan heliks di sekeliling tiang pancang atas
 * dengan ujung tali sedikit menjuntai ke samping.
 */
export function createMooringRopeGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const turns = 2.45;
  const steps = 16;
  const baseRadius = 0.132;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * Math.PI * 2 * turns;
    const y = -0.055 + t * 0.105 + Math.sin(ang * 2) * 0.004;
    const r = baseRadius + (t > 0.85 ? (t - 0.85) * 0.12 : 0) + Math.cos(ang * 3) * 0.004;
    pts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
  }
  // Ekor tali pendek yang menggantung turun dari lilitan terakhir
  const last = pts[pts.length - 1]!;
  pts.push(new THREE.Vector3(last.x * 1.15, last.y - 0.08, last.z * 1.15));
  pts.push(new THREE.Vector3(last.x * 1.08, last.y - 0.19, last.z * 1.12));

  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 16, 0.017, 4, false);
}

/** Kepala paku/baut besi tempa berkubah rendah (tanpa alas bawah tersembunyi) untuk papan dek. */
export function createPierBoltGeometry(): THREE.BufferGeometry {
  return new THREE.ConeGeometry(0.02, 0.014, 5, 1, true);
}
