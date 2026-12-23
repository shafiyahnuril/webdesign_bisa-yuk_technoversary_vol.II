import * as THREE from "three";

/**
 * Piring keramik stoneware/porselen (diameter luar tepat 3.20, radius 1.60)
 * dengan kaki cincin bawah, cekungan makan halus, bibir tepi membulat, dan riak kerajinan tipis.
 */
export function createCeramicPlateGeometry(): THREE.BufferGeometry {
  const lathePoints = [
    new THREE.Vector2(0.0, 0.012),
    new THREE.Vector2(0.92, 0.012),
    new THREE.Vector2(0.98, 0.0), // cincin kaki keramik (foot ring)
    new THREE.Vector2(1.08, 0.0),
    new THREE.Vector2(1.16, 0.022),
    new THREE.Vector2(1.44, 0.058),
    new THREE.Vector2(1.585, 0.132),
    new THREE.Vector2(1.6, 0.156), // tepi bibir luar membulat
    new THREE.Vector2(1.565, 0.168),
    new THREE.Vector2(1.515, 0.158),
    new THREE.Vector2(1.37, 0.078),
    new THREE.Vector2(1.13, 0.044),
    new THREE.Vector2(0.84, 0.036),
    new THREE.Vector2(0.0, 0.034),
  ];

  const geom = new THREE.LatheGeometry(lathePoints, 44);
  const pos = geom.getAttribute("position")!;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 1.25 && y > 0.08) {
      // Undulasi halus sangat tipis khas keramik buatan tangan (tidak kaku plastik)
      const a = Math.atan2(z, x);
      const subtleWave =
        (Math.sin(a * 3 + 0.5) * 0.004 + Math.cos(a * 5) * 0.002) * ((r - 1.25) / 0.35);
      pos.setY(i, y + subtleWave);
    }
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Potongan filet salmon realistis (loin cut): sisi punggung lebih tebal melandai ke sisi perut,
 * tepi organik agak asimetris, dan alur 3D myomere (lapisan serpihan otot) yang menangkap kilau basah.
 */
export function createSalmonFilletGeometry(): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(1, 28, 16);
  const pos = geom.getAttribute("position")!;
  const uv = geom.getAttribute("uv")!;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Proyeksi UV planar dari atas agar urat myomere dan marmer lemak bebas distorsi kutub bola
    const u = Math.max(0, Math.min(1, x * 0.5 + 0.5));
    const v = Math.max(0, Math.min(1, z * 0.5 + 0.5));
    uv.setXY(i, u, v);

    // Profil potongan loin: sisi kiri (-X) potongan tengah lebar, sisi kanan (+X) menirus ke arah ekor
    const tailTaper = 1 - THREE.MathUtils.smoothstep(x, -0.1, 1.0) * 0.3;
    const loinCurve = 0.09 * Math.sin(x * Math.PI * 0.9);
    const edgeOrganic = 1 + 0.055 * Math.sin(x * 4.2 + z * 2.6) + 0.03 * Math.cos(x * 7.5);

    // Sisi punggung (z < 0) lebih tebal, sisi perut (z > 0) melandai lebih tipis
    const dorsalThickness = 1.15 - THREE.MathUtils.smoothstep(z, -0.7, 0.85) * 0.42;

    if (y < 0) {
      // Alas rata menempel pada kulit panggang & dasar piring
      y *= 0.22;
    } else {
      // Bentuk balok potongan loin berbahu membulat (flat-topped shoulder, bukan kubah bola)
      y = Math.pow(y, 0.62) * dorsalThickness;
      // Alur 3D myomere chevron yang selaras dengan peta warna & normal marmer
      const chevron = Math.pow(Math.abs(v - 0.48), 1.35) * 1.15;
      const myoPhase = u * 8.5 - chevron + Math.sin(v * Math.PI * 2.4) * 0.28;
      const myoGroove = Math.pow(Math.abs(Math.sin(myoPhase * Math.PI)), 0.45);
      const topWeight = THREE.MathUtils.smoothstep(y, 0.15, 0.7);
      y += (myoGroove - 0.65) * 0.075 * topWeight;
    }

    x *= 1.32;
    z = (z * tailTaper * edgeOrganic + loinCurve) * 0.62;
    y *= 0.21;

    pos.setXYZ(i, x, y, z);
  }

  geom.computeVertexNormals();
  return geom;
}

/** Alas kulit salmon panggang yang mengikuti kontur potongan filet dengan tepi sedikit renyah mencuat. */
export function createSalmonSkinGeometry(): THREE.BufferGeometry {
  const geom = new THREE.CylinderGeometry(1.0, 1.05, 0.026, 22, 1);
  const pos = geom.getAttribute("position")!;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const tailTaper = 1 - THREE.MathUtils.smoothstep(x, -0.1, 1.0) * 0.3;
    const loinCurve = 0.09 * Math.sin(x * Math.PI * 0.9);
    const edgeRipple = 1 + 0.04 * Math.sin(x * 5.2 + z * 3.1);
    pos.setXYZ(i, x * 1.3, y, (z * tailTaper * edgeRipple + loinCurve) * 0.6);
  }
  geom.computeVertexNormals();
  return geom;
}

/** Menggabungkan beberapa geometri sederhana (position + uv) untuk alat makan hemat draw call. */
function mergeCutleryParts(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let offset = 0;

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
      for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + offset);
    } else {
      for (let i = 0; i < pos.count; i++) indices.push(i + offset);
    }
    offset += pos.count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  out.setIndex(indices);
  out.computeVertexNormals();
  return out;
}

/** Membuat bilah/gagang ergonomis melalui lofting profil elips sepanjang sumbu Z. */
function loftCutleryStrip(
  stations: readonly { z: number; halfW: number; halfH: number; yOff: number }[],
  radialSegs = 8,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i]!;
    const v = i / Math.max(1, stations.length - 1);
    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const x = Math.cos(a) * st.halfW;
      const y = st.yOff + Math.sin(a) * st.halfH;
      positions.push(x, y, st.z);
      uvs.push(j / radialSegs, v);

      if (i > 0 && j < radialSegs) {
        const cur = i * (radialSegs + 1) + j;
        const prv = cur - (radialSegs + 1);
        indices.push(prv, cur, prv + 1, prv + 1, cur, cur + 1);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Garpu makan baja sikat realistis (kepala + leher + 4 gigi melengkung meruncing dalam 1 mesh)
 * serta gagang ergonomis terpisah untuk kontras material slate/baja.
 */
export function createForkGeometries(): {
  steel: THREE.BufferGeometry;
  handle: THREE.BufferGeometry;
} {
  // Leher & bahu kepala garpu melengkung ergonomis
  const neck = loftCutleryStrip(
    [
      { z: 0.1, halfW: 0.04, halfH: 0.015, yOff: 0.016 },
      { z: -0.08, halfW: 0.028, halfH: 0.012, yOff: 0.018 },
      { z: -0.32, halfW: 0.032, halfH: 0.011, yOff: 0.022 },
      { z: -0.44, halfW: 0.072, halfH: 0.011, yOff: 0.014 },
      { z: -0.49, halfW: 0.082, halfH: 0.009, yOff: 0.012 },
    ],
    8,
  );

  // 4 gigi garpu ramping melengkung halus ke atas di ujung
  const tineParts: THREE.BufferGeometry[] = [neck];
  const tineXs = [-0.058, -0.019, 0.019, 0.058];
  for (const tx of tineXs) {
    const tine = loftCutleryStrip(
      [
        { z: -0.47, halfW: 0.011, halfH: 0.009, yOff: 0.012 },
        { z: -0.62, halfW: 0.009, halfH: 0.007, yOff: 0.014 },
        { z: -0.78, halfW: 0.006, halfH: 0.005, yOff: 0.024 },
        { z: -0.84, halfW: 0.002, halfH: 0.002, yOff: 0.029 },
      ],
      6,
    );
    tine.translate(tx, 0, 0);
    tineParts.push(tine);
  }

  // Gagang ergonomis sedikit melebar ke pangkal
  const handle = loftCutleryStrip(
    [
      { z: 0.84, halfW: 0.014, halfH: 0.009, yOff: 0.016 },
      { z: 0.78, halfW: 0.054, halfH: 0.018, yOff: 0.02 },
      { z: 0.56, halfW: 0.058, halfH: 0.02, yOff: 0.022 },
      { z: 0.28, halfW: 0.046, halfH: 0.017, yOff: 0.019 },
      { z: 0.08, halfW: 0.042, halfH: 0.016, yOff: 0.017 },
    ],
    8,
  );

  return { steel: mergeCutleryParts(tineParts), handle };
}

/**
 * Pisau makan baja sikat realistis: bilah berkontur dengan punggung tebal, sisi potong tajam
 * menghadap piring (+X), ujung membulat alami, bolster, dan gagang ergonomis.
 */
export function createKnifeGeometries(): {
  blade: THREE.BufferGeometry;
  handle: THREE.BufferGeometry;
} {
  // Bilah pisau: penampang wedge (punggung tebal di -X, tepi potong tipis di +X menghadap piring)
  const bladeStations = [
    { z: 0.08, spineX: -0.048, edgeX: 0.048, spineH: 0.015, edgeH: 0.011, yOff: 0.018 }, // bolster
    { z: -0.02, spineX: -0.058, edgeX: 0.072, spineH: 0.012, edgeH: 0.0025, yOff: 0.018 },
    { z: -0.34, spineX: -0.058, edgeX: 0.078, spineH: 0.011, edgeH: 0.002, yOff: 0.018 },
    { z: -0.64, spineX: -0.052, edgeX: 0.07, spineH: 0.009, edgeH: 0.002, yOff: 0.018 },
    { z: -0.82, spineX: -0.036, edgeX: 0.044, spineH: 0.007, edgeH: 0.0018, yOff: 0.018 },
    { z: -0.9, spineX: -0.012, edgeX: 0.008, spineH: 0.004, edgeH: 0.0015, yOff: 0.018 },
  ];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringPts = 6; // 6 titik keliling penampang wedge

  for (let i = 0; i < bladeStations.length; i++) {
    const s = bladeStations[i]!;
    const v = i / (bladeStations.length - 1);
    const midX = (s.spineX + s.edgeX) * 0.5;
    const profile: [number, number][] = [
      [s.spineX, s.yOff + s.spineH],
      [midX, s.yOff + s.spineH * 0.72],
      [s.edgeX, s.yOff + s.edgeH],
      [s.edgeX, s.yOff - s.edgeH],
      [midX, s.yOff - s.spineH * 0.72],
      [s.spineX, s.yOff - s.spineH],
    ];

    for (let j = 0; j <= ringPts; j++) {
      const [px, py] = profile[j % ringPts]!;
      positions.push(px, py, s.z);
      uvs.push(j / ringPts, v);
      if (i > 0 && j < ringPts) {
        const cur = i * (ringPts + 1) + j;
        const prv = cur - (ringPts + 1);
        indices.push(prv, cur, prv + 1, prv + 1, cur, cur + 1);
      }
    }
  }

  const blade = new THREE.BufferGeometry();
  blade.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  blade.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  blade.setIndex(indices);
  blade.computeVertexNormals();

  const handle = loftCutleryStrip(
    [
      { z: 0.84, halfW: 0.018, halfH: 0.012, yOff: 0.019 },
      { z: 0.76, halfW: 0.056, halfH: 0.022, yOff: 0.022 },
      { z: 0.44, halfW: 0.054, halfH: 0.022, yOff: 0.022 },
      { z: 0.08, halfW: 0.048, halfH: 0.017, yOff: 0.019 },
    ],
    8,
  );

  return { blade, handle };
}
