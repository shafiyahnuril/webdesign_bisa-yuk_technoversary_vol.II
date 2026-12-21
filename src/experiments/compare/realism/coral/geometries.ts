import * as THREE from "three";
import { createRng, rngRange } from "../../../../stage/util/rng";

interface MeshBuilder {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
}

function createMeshBuilder(): MeshBuilder {
  return { positions: [], normals: [], uvs: [], colors: [], indices: [] };
}

function finalizeGeometry(builder: MeshBuilder, recomputeNormals = true): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(builder.positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(builder.normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(builder.uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(builder.colors, 3));
  geometry.setIndex(builder.indices);
  if (recomputeNormals) geometry.computeVertexNormals();
  return geometry;
}

/**
 * Tambah satu cabang organik meruncing sepanjang kurva titik 3D dengan ujung kubah membulat,
 * alur permukaan halus, dan gradien warna vertex linear (pangkal gelap -> ujung muda terang).
 */
function appendOrganicBranch(
  out: MeshBuilder,
  points: THREE.Vector3[],
  radii: number[],
  sides: number,
  seed: number,
  baseShade: number,
  tipLift: number,
): void {
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const rot = new THREE.Quaternion();

  // Tambah satu cincin pembulatan di ujung agar tidak terpotong datar seperti silinder
  const last = points[points.length - 1]!;
  const prev = points[points.length - 2]!;
  const tipDir = new THREE.Vector3().subVectors(last, prev).normalize();
  const tipRadius = radii[radii.length - 1]!;
  const fullPoints = [...points, last.clone().addScaledVector(tipDir, tipRadius * 0.95)];
  const fullRadii = [...radii, tipRadius * 0.45];

  const start = out.positions.length / 3;
  const count = fullPoints.length;

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const point = fullPoints[i]!;
    const before = fullPoints[Math.max(0, i - 1)]!;
    const after = fullPoints[Math.min(count - 1, i + 1)]!;
    tangent.subVectors(after, before).normalize();
    rot.setFromUnitVectors(up, tangent);

    // Gradien linear: pangkal gelap (AO), batang kaya pigmen, ujung pertumbuhan pucat terang
    const tipMix = THREE.MathUtils.smoothstep(t, 0.62, 1.0);
    const shadeBase = THREE.MathUtils.lerp(baseShade, 0.88, Math.pow(t, 0.7));
    const cr = shadeBase + tipMix * tipLift * 0.34;
    const cg = shadeBase + tipMix * tipLift * 0.32;
    const cb = shadeBase * 0.96 + tipMix * tipLift * 0.28;

    const rBase = fullRadii[i]!;
    // Tonjolan polip halus di sepanjang batang, mengecil di ujung agar tip tetap ramping
    const bumpEnv = Math.sin(t * Math.PI);

    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const flute =
        1 +
        0.09 * Math.sin(a * 3 + seed + t * 5.2) * bumpEnv +
        0.06 * Math.cos(a * 2 - t * 9.5 + seed * 1.7) * bumpEnv;
      radial.set(Math.cos(a), 0, Math.sin(a)).applyQuaternion(rot);

      out.positions.push(
        point.x + radial.x * rBase * flute,
        point.y + radial.y * rBase * flute,
        point.z + radial.z * rBase * flute,
      );
      out.normals.push(radial.x, radial.y, radial.z);
      out.uvs.push(j / sides, t);
      out.colors.push(cr, cg, cb);

      if (i > 0 && j < sides) {
        const cur = start + i * (sides + 1) + j;
        const prv = cur - (sides + 1);
        out.indices.push(prv, cur, prv + 1, prv + 1, cur, cur + 1);
      }
    }
  }

  // Tutup puncak kubah membulat di ujung cabang
  const apexPos = last.clone().addScaledVector(tipDir, tipRadius * 1.35);
  const apexIdx = out.positions.length / 3;
  out.positions.push(apexPos.x, apexPos.y, apexPos.z);
  out.normals.push(tipDir.x, tipDir.y, tipDir.z);
  out.uvs.push(0.5, 1.0);
  out.colors.push(0.88 + tipLift * 0.36, 0.88 + tipLift * 0.34, 0.85 + tipLift * 0.3);

  const lastRingStart = start + (count - 1) * (sides + 1);
  for (let j = 0; j < sides; j++) {
    out.indices.push(apexIdx, lastRingStart + j + 1, lastRingStart + j);
  }
}

/**
 * Karang bercabang (staghorn Acropora) 3 tingkat: batang utama berlekuk, cabang sekunder
 * tidak beraturan, dan tunas tersier pendek dengan ujung meruncing membulat.
 */
export function createStaghornGeometry(variant: number): THREE.BufferGeometry {
  const rng = createRng(7100 + variant * 137);
  const out = createMeshBuilder();

  // Batang utama dengan kelokan organik alami
  const trunkPts: THREE.Vector3[] = [];
  const trunkRadii: number[] = [];
  const trunkSteps = 5;
  let cx = 0;
  let cz = 0;
  const totalH = rngRange(rng, 0.96, 1.14);
  for (let i = 0; i <= trunkSteps; i++) {
    const t = i / trunkSteps;
    if (i > 0) {
      cx += rngRange(rng, -0.055, 0.055);
      cz += rngRange(rng, -0.05, 0.05);
    }
    trunkPts.push(new THREE.Vector3(cx, t * totalH, cz));
    // Pangkal melebar sedikit lalu meruncing halus ke ujung aksial
    const r = THREE.MathUtils.lerp(0.098, 0.018, Math.pow(t, 0.82)) * (i === 0 ? 1.12 : 1);
    trunkRadii.push(r);
  }
  appendOrganicBranch(out, trunkPts, trunkRadii, 6, variant * 2.1, 0.36, 1.05);

  // 3 cabang sekunder keluar dari ketinggian & sudut asimetris lalu melengkung ke atas
  const forkCount = 3;
  for (let f = 0; f < forkCount; f++) {
    const attachIdx = Math.min(trunkSteps - 1, Math.max(1, Math.floor(1 + f * 1.4)));
    const origin = trunkPts[attachIdx]!;
    const baseR = trunkRadii[attachIdx]! * rngRange(rng, 0.62, 0.78);
    const az = f * ((Math.PI * 2) / forkCount) + rngRange(rng, -0.45, 0.45) + variant * 0.8;
    const reach = rngRange(rng, 0.24, 0.36);
    const rise = rngRange(rng, 0.34, 0.52);

    const p0 = origin.clone();
    const p1 = origin
      .clone()
      .add(
        new THREE.Vector3(Math.cos(az) * reach * 0.42, rise * 0.32, Math.sin(az) * reach * 0.42),
      );
    const p2 = origin
      .clone()
      .add(
        new THREE.Vector3(
          Math.cos(az + 0.14) * reach * 0.82,
          rise * 0.68,
          Math.sin(az + 0.14) * reach * 0.82,
        ),
      );
    const p3 = origin
      .clone()
      .add(new THREE.Vector3(Math.cos(az + 0.06) * reach, rise, Math.sin(az + 0.06) * reach));

    appendOrganicBranch(
      out,
      [p0, p1, p2, p3],
      [baseR, baseR * 0.72, baseR * 0.44, Math.max(0.013, baseR * 0.24)],
      5,
      variant * 5.3 + f * 3.1,
      0.5,
      1.1,
    );

    // Tunas tersier pendek yang mencuat ke atas (ciri khas Acropora hidup)
    if (f < 2 || variant % 2 === 0) {
      const budAz = az + rngRange(rng, 0.6, 1.3) * (f % 2 === 0 ? 1 : -1);
      const budReach = rngRange(rng, 0.1, 0.16);
      const budRise = rngRange(rng, 0.16, 0.24);
      const b0 = p1.clone().lerp(p2, 0.45);
      const b1 = b0
        .clone()
        .add(
          new THREE.Vector3(
            Math.cos(budAz) * budReach * 0.6,
            budRise * 0.52,
            Math.sin(budAz) * budReach * 0.6,
          ),
        );
      const b2 = b0
        .clone()
        .add(new THREE.Vector3(Math.cos(budAz) * budReach, budRise, Math.sin(budAz) * budReach));
      const budR = baseR * 0.56;
      appendOrganicBranch(
        out,
        [b0, b1, b2],
        [budR, budR * 0.58, 0.012],
        4,
        variant + f * 7.4,
        0.6,
        1.15,
      );
    }
  }

  return finalizeGeometry(out, true);
}

/**
 * Karang otak/masif (Diploria / Porites) dengan alur meandroid berliku 3D,
 * pangkal sedikit pipih menempel batu, dan oklusi lembah tertanam pada warna vertex.
 */
export function createBrainCoralGeometry(variant: number): THREE.BufferGeometry {
  const base = new THREE.SphereGeometry(1, 18, 12);
  const pos = base.attributes.position!;
  const colors = new Float32Array(pos.count * 3);
  const seed = variant * 2.7 + 0.6;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);

    // Asimetri makro kubah karang (bukan bola simetris)
    const macroLobe =
      1 +
      0.085 * Math.sin(a * 3 + seed) +
      0.055 * Math.cos(a * 5 - y * 2.6 + seed * 1.4) +
      0.04 * Math.sin(x * 3.1 - z * 2.8);

    // Medan alur meandroid berliku khas karang otak
    const wx = x + 0.34 * Math.sin(y * 3.9 + z * 3.2 + seed);
    const wy = y + 0.34 * Math.sin(z * 4.2 - x * 3.1 + seed * 1.6);
    const wz = z + 0.34 * Math.sin(x * 3.6 + y * 3.8 - seed * 0.8);
    const wave =
      variant % 2 === 0
        ? Math.sin(wx * 8.6 + Math.sin(wz * 6.4) * 1.7) *
          Math.cos(wy * 7.4 + Math.sin(wx * 5.8) * 1.5)
        : Math.sin(wx * 7.2 + wz * 6.2) * Math.sin(wy * 7.2 - wx * 5.4);
    const ridge = Math.pow(Math.abs(wave), 0.7);

    // Kurangi kedalaman alur di sisi paling bawah yang menempel substrat
    const topMask = THREE.MathUtils.smoothstep(y, -0.55, 0.1);
    const radialScale = macroLobe + (ridge * 0.082 - (1 - ridge) * 0.042) * topMask;

    // Pipihkan dasar agar tampak menempel mantap di batu karang
    const yShaped = y < -0.25 ? -0.25 + (y + 0.25) * 0.45 : y * (0.94 + 0.06 * ridge);
    pos.setXYZ(i, x * radialScale, yShaped, z * radialScale);

    // Warna vertex linear: lembah & pangkal gelap (AO), puncak punggung alur lebih terang
    const baseAo = THREE.MathUtils.smoothstep(y, -0.85, 0.35);
    const shade = (0.34 + 0.56 * baseAo) * (0.66 + 0.46 * ridge);
    const crestLift = Math.max(0, ridge - 0.55) * topMask * 0.26;
    colors[i * 3] = shade + crestLift;
    colors[i * 3 + 1] = shade + crestLift * 0.96;
    colors[i * 3 + 2] = shade * 0.96 + crestLift * 0.88;
  }

  base.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  base.computeVertexNormals();
  return base;
}

/**
 * Karang meja (Acropora hyacinthus): tangkai penopang berakar ke batu, piringan bergelombang
 * bertepi keriting (scalloped), serta tunas polip vertikal kecil di permukaan atas.
 */
export function createTableCoralGeometry(variant: number): THREE.BufferGeometry {
  const out = createMeshBuilder();
  const rng = createRng(8200 + variant * 97);
  const phase = variant * 1.9;

  // 1. Tangkai penopang berlekuk dari pangkal (y = -0.92) ke bawah piringan (y = -0.02)
  const stalkPts = [
    new THREE.Vector3(rngRange(rng, -0.06, 0.06), -0.92, rngRange(rng, -0.06, 0.06)),
    new THREE.Vector3(rngRange(rng, -0.05, 0.05), -0.58, rngRange(rng, -0.05, 0.05)),
    new THREE.Vector3(rngRange(rng, -0.04, 0.04), -0.24, rngRange(rng, -0.04, 0.04)),
    new THREE.Vector3(0, -0.01, 0),
  ];
  appendOrganicBranch(out, stalkPts, [0.22, 0.14, 0.15, 0.28], 6, variant + 0.5, 0.3, 0.18);

  // 2. Piringan meja bertepi scalloped/ruffled dengan beberapa cincin konsentris
  const radialSegs = 20;
  const rings = [
    // Bawah (tengah -> tepi) lalu atas (tepi -> tengah) membentuk solid tertutup
    { r: 0.22, y: -0.09, wave: 0.01, shade: 0.34, uvR: 0.12 },
    { r: 0.64, y: -0.05, wave: 0.03, shade: 0.4, uvR: 0.34 },
    { r: 0.96, y: 0.01, wave: 0.055, shade: 0.66, uvR: 0.48 },
    { r: 1.02, y: 0.065, wave: 0.065, shade: 1.12, uvR: 0.5 },
    { r: 0.88, y: 0.085, wave: 0.04, shade: 0.98, uvR: 0.42 },
    { r: 0.48, y: 0.055, wave: 0.02, shade: 0.82, uvR: 0.22 },
    { r: 0.06, y: 0.035, wave: 0.005, shade: 0.74, uvR: 0.03 },
  ];

  const plateStart = out.positions.length / 3;
  for (let ri = 0; ri < rings.length; ri++) {
    const ring = rings[ri]!;
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const scallop =
        1 +
        0.105 * Math.sin(a * 7 + phase) +
        0.058 * Math.cos(a * 11 - phase * 1.3) +
        0.045 * Math.sin(a * 3 + phase * 0.7);
      const r = ring.r * (ri === 0 || ri === rings.length - 1 ? 1 : scallop);
      const ruffleY =
        ring.wave * Math.sin(a * 6 + phase * 0.9) + ring.wave * 0.55 * Math.cos(a * 9 - phase);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = ring.y + ruffleY;

      out.positions.push(x, y, z);
      out.normals.push(0, ri < 3 ? -1 : 1, 0);
      out.uvs.push(0.5 + Math.cos(a) * ring.uvR, 0.5 + Math.sin(a) * ring.uvR);

      // Tepi pertumbuhan luar lebih cerah krem pucat
      const rimBright = ri === 3 ? 0.14 : ri === 4 ? 0.06 : 0;
      out.colors.push(
        ring.shade + rimBright,
        ring.shade + rimBright * 0.96,
        ring.shade * 0.96 + rimBright * 0.84,
      );

      if (ri > 0 && j < radialSegs) {
        const cur = plateStart + ri * (radialSegs + 1) + j;
        const prv = cur - (radialSegs + 1);
        out.indices.push(prv, cur, prv + 1, prv + 1, cur, cur + 1);
      }
    }
  }

  // 3. Tunas polip vertikal pendek di permukaan atas piringan (khas Acropora meja)
  const budCount = 6;
  for (let b = 0; b < budCount; b++) {
    const ang = (b / budCount) * Math.PI * 2 + rngRange(rng, -0.25, 0.25);
    const rad = rngRange(rng, 0.22, 0.74);
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const h = rngRange(rng, 0.07, 0.13);
    appendOrganicBranch(
      out,
      [
        new THREE.Vector3(bx, 0.035, bz),
        new THREE.Vector3(bx + Math.cos(ang) * 0.02, 0.035 + h, bz + Math.sin(ang) * 0.02),
      ],
      [0.034, 0.015],
      4,
      variant * 4.1 + b * 1.7,
      0.74,
      0.95,
    );
  }

  return finalizeGeometry(out, true);
}

/** Batu dasar terumbu berundak dan berongga (pengganti ikosahedron polos v1). */
export function createReefRockGeometry(): THREE.BufferGeometry {
  const geom = new THREE.IcosahedronGeometry(1, 1);
  const pos = geom.attributes.position!;
  const uvs = new Float32Array(pos.count * 2);
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);

    const crag =
      1 +
      0.16 * Math.sin(a * 4 + y * 3.1) +
      0.11 * Math.cos(a * 7 - y * 5.2) +
      0.08 * Math.sin(x * 5.4 + z * 4.8);
    // Bagian bawah diratakan supaya menapak kokoh di dasar pasir
    const ny = y < -0.2 ? -0.2 + (y + 0.2) * 0.35 : y * (0.9 + 0.16 * Math.sin(a * 3 + 0.7));
    const nx = x * crag;
    const nz = z * crag;
    pos.setXYZ(i, nx, ny, nz);

    uvs[i * 2] = nx * 0.5 + 0.5;
    uvs[i * 2 + 1] = nz * 0.5 + 0.5;

    const ao = THREE.MathUtils.lerp(0.42, 1.0, THREE.MathUtils.smoothstep(ny, -0.5, 0.75));
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao;
    colors[i * 3 + 2] = ao * 0.98;
  }

  geom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  return geom;
}

/** Kerikil dan pecahan batu karang kecil untuk ditabur di sekitar pangkal koloni. */
export function createRubbleGeometry(): THREE.BufferGeometry {
  const geom = new THREE.IcosahedronGeometry(1, 0);
  const pos = geom.attributes.position!;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const d = 1 + 0.2 * Math.sin(x * 4.3 + y * 5.1) + 0.14 * Math.cos(z * 6.2);
    pos.setXYZ(i, x * d, y * 0.55 * d, z * d);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Dasar pasir laut bergelombang dengan riak alami dan oklusi kontak halus
 * di bawah setiap gugus batu karang agar koloni terasa menjejak di dasar laut.
 */
export function createSeabedGeometry(
  clusterPoints: readonly (readonly [number, number])[],
): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(16, 10, 26, 16);
  geom.rotateX(-Math.PI / 2);
  const pos = geom.attributes.position!;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Koordinat dunia Z = z - 1.2 (karena seabed ditempatkan di z = -1.2)
    const wz = z - 1.2;

    const swell =
      0.026 * Math.sin(x * 0.75 + wz * 0.9) +
      0.015 * Math.cos(x * 1.9 - wz * 1.4) +
      0.008 * Math.sin(x * 4.2 + wz * 2.1);

    // Oklusi kontak + gundukan pasir tipis di sekitar pangkal tiap gugus karang
    let contactAo = 1.0;
    let mound = 0;
    for (const [cx, cz] of clusterPoints) {
      const dist = Math.hypot(x - cx, wz - cz);
      if (dist < 1.35) {
        const k = 1 - dist / 1.35;
        contactAo = Math.min(contactAo, 1 - k * k * 0.44);
        mound += Math.exp(-dist * dist * 1.8) * 0.045;
      }
    }

    pos.setY(i, swell + mound);
    colors[i * 3] = contactAo;
    colors[i * 3 + 1] = contactAo * 0.99;
    colors[i * 3 + 2] = contactAo * 0.96;
  }

  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  return geom;
}
