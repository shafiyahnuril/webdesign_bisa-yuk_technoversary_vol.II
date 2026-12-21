import * as THREE from "three";

interface MeshData {
  positions: number[];
  uvs: number[];
  indices: number[];
}

function createMeshData(): MeshData {
  return { positions: [], uvs: [], indices: [] };
}

function buildGeometry(data: MeshData): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(data.positions, 3));
  geom.setAttribute("uv", new THREE.Float32BufferAttribute(data.uvs, 2));
  geom.setIndex(data.indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Menyatukan beberapa BufferGeometry terindeks sederhana (position + uv) menjadi satu geometri
 * agar jumlah draw call tetap hemat untuk kawanan ikan Bab 6.
 */
function mergeSimpleGeometries(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  for (const g of geoms) {
    const pos = g.getAttribute("position")!;
    const uv = g.getAttribute("uv");
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (uv) {
        uvs.push(uv.getX(i), uv.getY(i));
      } else {
        uvs.push(0.5, 0.5);
      }
    }
    const idx = g.getIndex();
    if (idx) {
      for (let i = 0; i < idx.count; i++) {
        indices.push(idx.getX(i) + vertexOffset);
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices.push(i + vertexOffset);
      }
    }
    vertexOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Profil tubuh ikan fusiform realistis dari pangkal ekor (u=0, x=-0.92) ke moncong (u=1, x=+0.96).
 * Mengembalikan tinggi punggung (topY), kedalaman perut (botY), dan setengah lebar badan (halfZ).
 */
function sampleFishProfile(u: number): { x: number; topY: number; botY: number; halfZ: number } {
  const x = -0.92 + u * 1.88;
  // Lengkungan punggung dan perut hidrodinamis khas ikan pelagis/karang
  let topY: number;
  let botY: number;
  let halfZ: number;

  if (u < 0.14) {
    // Batang ekor (caudal peduncle) ramping
    const k = u / 0.14;
    topY = THREE.MathUtils.lerp(0.068, 0.145, k * k);
    botY = THREE.MathUtils.lerp(-0.068, -0.13, k * k);
    halfZ = THREE.MathUtils.lerp(0.032, 0.068, k);
  } else if (u < 0.62) {
    // Badan utama: puncak lengkung punggung sekitar u = 0.56
    const k = (u - 0.14) / 0.48;
    const arch = Math.sin(k * Math.PI * 0.5);
    topY = 0.145 + arch * 0.275;
    botY = -0.13 - Math.pow(arch, 0.85) * 0.245;
    halfZ = 0.068 + Math.sin(k * Math.PI * 0.62) * 0.148;
  } else {
    // Kepala meruncing ke moncong dengan sedikit tonjolan rahang bawah
    const k = (u - 0.62) / 0.38;
    const taper = Math.cos(k * Math.PI * 0.5);
    topY = 0.42 * Math.pow(taper, 0.78);
    botY = -0.375 * Math.pow(taper, 0.88);
    halfZ = 0.205 * Math.pow(taper, 0.84);
  }

  // Sedikit tonjolan pelat insang (operkulum) di sekitar u = 0.72
  const gillBulge = Math.exp(-Math.pow((u - 0.73) / 0.032, 2)) * 0.015;
  const gillGroove = Math.exp(-Math.pow((u - 0.695) / 0.015, 2)) * 0.01;
  halfZ = Math.max(0.008, halfZ + gillBulge - gillGroove);

  return { x, topY, botY, halfZ };
}

/**
 * Badan ikan fusiform realistis dengan lekuk operkulum (tutup insang), punggung membulat,
 * lunas perut ramping, dan celah mulut tipis di ujung moncong.
 */
export function createFishBodyGeometry(): THREE.BufferGeometry {
  const uStations = 16;
  const radialSegs = 14;
  const data = createMeshData();

  for (let i = 0; i <= uStations; i++) {
    const u = i / uStations;
    const { x, topY, botY, halfZ } = sampleFishProfile(u);
    const midY = (topY + botY) * 0.5;
    const radY = (topY - botY) * 0.5;

    for (let j = 0; j <= radialSegs; j++) {
      // theta = 0 sisi +Z, PI/2 punggung (+Y), PI sisi -Z, 3PI/2 perut (-Y)
      const theta = (j / radialSegs) * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Penampang tetes-air: punggung lebih penuh, perut sedikit lebih runcing (keel)
      const zShape = sinT < 0 ? 1 - Math.abs(sinT) * 0.24 : 1 - sinT * 0.08;
      let px = x;
      let py = midY + sinT * radY;
      let pz = cosT * halfZ * zShape;

      // Lekuk celah mulut tipis tepat di ujung moncong
      if (i === uStations) {
        px = 0.965 - Math.abs(sinT) * 0.025;
        py = -0.02 + sinT * 0.025;
        pz = cosT * 0.015;
      } else if (u > 0.88 && sinT < -0.1 && sinT > -0.55) {
        pz *= 0.86;
      }

      data.positions.push(px, py, pz);
      // UV: u = ekor(0)->moncong(1), v = perut(0)->punggung(1) agar tekstur sisik & insang simetris kiri-kanan
      data.uvs.push(u, 0.5 + 0.5 * sinT);

      if (i > 0 && j < radialSegs) {
        const cur = i * (radialSegs + 1) + j;
        const prv = cur - (radialSegs + 1);
        data.indices.push(prv, cur, prv + 1, prv + 1, cur, cur + 1);
      }
    }
  }

  return buildGeometry(data);
}

/**
 * Sirip ekor bercabang (forked caudal fin) dengan ketebalan menipis ke tepi belakang
 * dan pivot tepat di pangkal ekor x = 0 untuk ayunan renang.
 */
export function createCaudalFinGeometry(): THREE.BufferGeometry {
  const uSegs = 5;
  const vSegs = 8;
  const data = createMeshData();

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs; // 0 = pangkal ekor, 1 = ujung sirip
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs; // 0 = lobus bawah, 0.5 = takik tengah, 1 = lobus atas
      const sv = (v - 0.5) * 2; // -1..1
      const absSv = Math.abs(sv);

      // Takik cabang (fork) di bagian tengah belakang sirip ekor
      const forkPull = Math.pow(1 - absSv, 1.8) * 0.24 * Math.pow(u, 1.35);
      const x = -(u * 0.62 - forkPull);
      // Pelebaran lobus ekor atas dan bawah
      const spread = 0.07 + Math.pow(u, 0.78) * 0.34 * (0.72 + 0.28 * absSv);
      const y = sv * spread;
      // Sedikit lengkung halus di sumbu Z agar menangkap kilau cahaya
      const z = Math.sin(u * Math.PI) * 0.012 * (1 - absSv * 0.5);

      data.positions.push(x, y, z);
      data.uvs.push(u, v);

      if (i > 0 && j < vSegs) {
        const cur = i * (vSegs + 1) + j;
        const prv = cur - (vSegs + 1);
        data.indices.push(prv, cur, prv + 1, prv + 1, cur, cur + 1);
      }
    }
  }

  return buildGeometry(data);
}

/** Membuat satu bilah sirip melengkung tipis (untuk punggung, anal, perut, atau dada). */
function createSweptFinBlade(
  basePts: readonly [number, number, number][],
  tipPts: readonly [number, number, number][],
  camberZ = 0,
): THREE.BufferGeometry {
  const n = basePts.length;
  const data = createMeshData();

  for (let row = 0; row <= 2; row++) {
    const u = row / 2; // 0 = pangkal, 1 = tepi luar
    for (let i = 0; i < n; i++) {
      const b = basePts[i]!;
      const t = tipPts[i]!;
      const x = THREE.MathUtils.lerp(b[0], t[0], u);
      const y = THREE.MathUtils.lerp(b[1], t[1], u);
      const z = THREE.MathUtils.lerp(b[2], t[2], u) + Math.sin(u * Math.PI) * camberZ;
      data.positions.push(x, y, z);
      data.uvs.push(u, i / Math.max(1, n - 1));

      if (row > 0 && i < n - 1) {
        const cur = row * n + i;
        const prv = cur - n;
        data.indices.push(prv, cur, prv + 1, prv + 1, cur, cur + 1);
      }
    }
  }

  return buildGeometry(data);
}

/**
 * Menggabungkan sirip punggung, sirip anal, dan sepasang sirip perut ke dalam satu mesh
 * untuk menghemat draw call sambil mempertahankan siluet anatomi ikan asli.
 */
export function createMergedBodyFinsGeometry(): THREE.BufferGeometry {
  // Sirip punggung utama menyapu ke belakang
  const dorsal = createSweptFinBlade(
    [
      [0.24, 0.37, 0],
      [0.06, 0.39, 0],
      [-0.14, 0.34, 0],
      [-0.36, 0.26, 0],
      [-0.54, 0.18, 0],
    ],
    [
      [0.08, 0.68, 0],
      [-0.12, 0.65, 0],
      [-0.32, 0.54, 0],
      [-0.5, 0.41, 0],
      [-0.64, 0.24, 0],
    ],
    0.01,
  );

  // Sirip anal di sisi perut belakang
  const anal = createSweptFinBlade(
    [
      [-0.24, -0.25, 0],
      [-0.44, -0.19, 0],
      [-0.62, -0.13, 0],
    ],
    [
      [-0.36, -0.46, 0],
      [-0.56, -0.37, 0],
      [-0.72, -0.21, 0],
    ],
    -0.008,
  );

  // Sepasang sirip perut (pelvic) kecil simetris kiri & kanan
  const pelvicL = createSweptFinBlade(
    [
      [0.08, -0.33, 0.055],
      [-0.04, -0.32, 0.05],
      [-0.14, -0.3, 0.04],
    ],
    [
      [-0.08, -0.5, 0.14],
      [-0.19, -0.46, 0.13],
      [-0.26, -0.37, 0.1],
    ],
    0.015,
  );
  const pelvicR = createSweptFinBlade(
    [
      [0.08, -0.33, -0.055],
      [-0.04, -0.32, -0.05],
      [-0.14, -0.3, -0.04],
    ],
    [
      [-0.08, -0.5, -0.14],
      [-0.19, -0.46, -0.13],
      [-0.26, -0.37, -0.1],
    ],
    -0.015,
  );

  return mergeSimpleGeometries([dorsal, anal, pelvicL, pelvicR]);
}

/** Sirip dada melengkung (pivot di pangkal bahu x=0, y=0, z=0) untuk gerak mengayuh lembut. */
export function createPectoralFinGeometry(side: 1 | -1): THREE.BufferGeometry {
  return createSweptFinBlade(
    [
      [0.02, 0.04, 0],
      [0.0, 0.0, 0],
      [-0.02, -0.05, 0],
    ],
    [
      [-0.24, 0.02, side * 0.24],
      [-0.34, -0.08, side * 0.28],
      [-0.28, -0.16, side * 0.18],
    ],
    side * 0.022,
  );
}

/** Sepasang sirip dada kiri & kanan pada pangkal bahu (1 draw call per ikan). */
export function createMergedPectoralFinsGeometry(): THREE.BufferGeometry {
  const left = createPectoralFinGeometry(1);
  left.translate(0, 0, 0.155);
  const right = createPectoralFinGeometry(-1);
  right.translate(0, 0, -0.155);
  return mergeSimpleGeometries([left, right]);
}

/**
 * Sepasang bola mata mengilap kiri & kanan digabung dalam satu BufferGeometry (1 draw call per ikan)
 * dengan UV menghadap ke luar agar iris & pupil tepat mengarah ke samping.
 */
export function createFishEyesGeometry(): THREE.BufferGeometry {
  const makeEye = (side: 1 | -1) => {
    const g = new THREE.SphereGeometry(0.062, 10, 8);
    // Pipihkan sedikit ke arah sumbu Z agar tidak menonjol berlebihan dari rongga mata
    g.scale(1.0, 1.0, 0.68);
    const pos = g.getAttribute("position")!;
    const uv = g.getAttribute("uv")!;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      // Proyeksi planar sisi luar agar iris & pupil terpusat rapi pada sisi mata yang terlihat
      uv.setXY(i, 0.5 + (px / 0.062) * 0.5, 0.5 + (py / 0.062) * 0.5);
    }
    g.translate(0.62, 0.085, side * 0.118);
    return g;
  };
  return mergeSimpleGeometries([makeEye(1), makeEye(-1)]);
}
