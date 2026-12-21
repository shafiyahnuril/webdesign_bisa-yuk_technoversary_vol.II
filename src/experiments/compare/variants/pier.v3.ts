import * as THREE from "three";
import { disposeObject } from "../../../stage/util/dispose";

interface PlankSpec {
  width: number;
  gap: number;
  sag: number;
  tilt: number;
  tint: number;
}

function makeRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function makeWoodTexture(seed: number, base: string, dark: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kanvas tekstur kayu tidak tersedia");

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const rng = makeRng(seed);
  // Serat kayu memanjang (searah sumbu Y tekstur = sumbu panjang papan).
  for (let i = 0; i < 140; i++) {
    const x = rng() * canvas.width;
    const w = 1 + rng() * 3;
    const alpha = 0.04 + rng() * 0.08;
    ctx.fillStyle = `rgba(40, 28, 18, ${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, w, canvas.height);
  }
  // Noda dan keausan
  for (let i = 0; i < 220; i++) {
    const x = rng() * canvas.width;
    const y = rng() * canvas.height;
    const r = 2 + rng() * 10;
    const alpha = 0.02 + rng() * 0.05;
    ctx.fillStyle = `rgba(25, 18, 10, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (1.5 + rng()), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Garis serat halus
  ctx.strokeStyle = dark;
  ctx.globalAlpha = 0.08;
  for (let i = 0; i < 55; i++) {
    const x = rng() * canvas.width;
    ctx.lineWidth = 0.5 + rng() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    let cx = x;
    for (let y = 0; y <= canvas.height; y += 32) {
      cx += (rng() - 0.5) * 10;
      ctx.lineTo(cx, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makePostTexture(): THREE.CanvasTexture {
  // Tekstur tiang: gradasi garis air (alga di bawah, kayu aus di atas).
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kanvas tekstur tiang tidak tersedia");

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  // Gradasi garis air: kayu kering hangat di atas -> kayu basah lebih gelap ->
  // sedikit alga di bawah, tetap hangat (bukan hitam pekat).
  grad.addColorStop(0, "#9a876a");
  grad.addColorStop(0.35, "#8a7a60");
  grad.addColorStop(0.55, "#766a54");
  grad.addColorStop(0.72, "#5f6148");
  grad.addColorStop(1, "#5a5a42");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const rng = makeRng(733);
  for (let i = 0; i < 180; i++) {
    const x = rng() * canvas.width;
    const y = rng() * canvas.height;
    const alpha = 0.03 + rng() * 0.06;
    ctx.fillStyle = `rgba(20, 25, 15, ${alpha.toFixed(3)})`;
    ctx.fillRect(x, y, 1 + rng() * 3, 6 + rng() * 24);
  }
  // Noda alga/teritip di zona bawah
  for (let i = 0; i < 120; i++) {
    const x = rng() * canvas.width;
    const y = canvas.height * (0.58 + rng() * 0.42);
    const r = 2 + rng() * 7;
    ctx.fillStyle = `rgba(55, 70, 35, ${(0.05 + rng() * 0.1).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function displacePlank(geometry: THREE.BoxGeometry, sag: number, seed: number): void {
  const pos = geometry.getAttribute("position");
  const rng = makeRng(seed);
  // Geser verteks sedikit untuk lengkung/aus alami.
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Kelengkungan memanjang (sag) di tengah bentang Z.
    const bend = -sag * (1 - Math.pow((z / 0.925) * 1.0, 2));
    // Keausan tepi kecil
    const wear = (rng() - 0.5) * 0.004;
    pos.setXYZ(i, x + wear, y + bend + (rng() - 0.5) * 0.003, z);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

function makePlankSpecs(): PlankSpec[] {
  const rng = makeRng(2026);
  const specs: PlankSpec[] = [];
  for (let i = 0; i < 9; i++) {
    specs.push({
      width: 0.165 + rng() * 0.05,
      gap: 0.008 + rng() * 0.018,
      sag: 0.006 + rng() * 0.018,
      tilt: (rng() - 0.5) * 0.025,
      tint: 0.82 + rng() * 0.2,
    });
  }
  return specs;
}

export async function build(): Promise<{ root: THREE.Object3D; dispose(): void }> {
  const group = new THREE.Group();
  group.name = "O-PIER-V3";

  const woodTex = makeWoodTexture(41, "#9a8668", "rgba(60,40,20,0.5)");
  woodTex.repeat.set(1, 2);
  const postTex = makePostTexture();

  const woodMat = new THREE.MeshStandardMaterial({
    color: "#b79d7a",
    map: woodTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: "#b5a88a",
    map: postTex,
    roughness: 0.9,
    metalness: 0.02,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: "#8a7b5a",
    roughness: 0.95,
    metalness: 0.0,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: "#6b6760",
    roughness: 0.45,
    metalness: 0.82,
  });
  const shellMat = new THREE.MeshStandardMaterial({
    color: "#b8ad8f",
    roughness: 0.95,
    metalness: 0.0,
  });

  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [woodMat, postMat, ropeMat, metalMat, shellMat];
  const ownedTextures: THREE.Texture[] = [woodTex, postTex];

  const rng = makeRng(912);
  const positions = [
    [2.15, -1.2],
    [3.25, -1.2],
    [2.3, -2.5],
    [3.4, -2.5],
  ] as const;

  // Tiang bulat meruncing dengan ketidakteraturan alami.
  for (let i = 0; i < positions.length; i++) {
    const [x, z] = positions[i]!;
    const radiusTop = 0.1 + (i % 2) * 0.01;
    const radiusBottom = 0.145 + (i % 2) * 0.012;
    const height = 4.0 + (rng() - 0.5) * 0.08;
    const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 14, 8, false);
    ownedGeometries.push(geo);

    // Displacement ringan untuk kesan aus/tidak sempurna.
    const pos = geo.getAttribute("position");
    for (let v = 0; v < pos.count; v++) {
      const py = pos.getY(v);
      const px = pos.getX(v);
      const pz = pos.getZ(v);
      const wobble = 1 + (Math.sin(py * 3.5 + i) * 0.015 + (rng() - 0.5) * 0.01);
      const lean = (rng() - 0.5) * 0.003;
      pos.setXYZ(v, px * wobble + lean, py, pz * wobble);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    const post = new THREE.Mesh(geo, postMat);
    post.name = `O-PIER-V3-POST-${i}`;
    post.position.set(x, -0.2 + (height - 4) * 0.5, z);
    post.rotation.y = rng() * Math.PI * 2;
    // Sedikit miring alami.
    post.rotation.x = (rng() - 0.5) * 0.03;
    post.rotation.z = (rng() - 0.5) * 0.03;
    group.add(post);

    // Cincin pelapukan/garis air (alga/teritip) di dasar.
    for (let j = 0; j < 7; j++) {
      const ringGeo = new THREE.TorusGeometry(radiusBottom * (0.98 + j * 0.01), 0.012, 6, 16);
      ownedGeometries.push(ringGeo);
      const ring = new THREE.Mesh(ringGeo, shellMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, -0.95 + j * 0.12 + (rng() - 0.5) * 0.03, z);
      ring.scale.set(1 + (rng() - 0.5) * 0.06, 1 + (rng() - 0.5) * 0.06, 1);
      group.add(ring);
    }

    // Teritip/gundukan kecil di zona air.
    for (let j = 0; j < 7; j++) {
      const a = rng() * Math.PI * 2;
      const r = radiusBottom * 0.95;
      const bGeo = new THREE.IcosahedronGeometry(0.028 + rng() * 0.02, 0);
      ownedGeometries.push(bGeo);
      const barnacle = new THREE.Mesh(bGeo, shellMat);
      barnacle.position.set(
        x + Math.cos(a) * r,
        -0.85 + rng() * 0.7,
        z + Math.sin(a) * r,
      );
      barnacle.scale.set(1, 0.7 + rng() * 0.5, 1);
      barnacle.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      group.add(barnacle);
    }

    // Tali pengikat di dekat balok atas.
    const ropeGeo = new THREE.TorusGeometry(radiusTop + 0.045, 0.022, 8, 24, Math.PI * 2);
    ownedGeometries.push(ropeGeo);
    const rope = new THREE.Mesh(ropeGeo, ropeMat);
    rope.rotation.x = Math.PI / 2 + (rng() - 0.5) * 0.15;
    rope.rotation.z = (rng() - 0.5) * 0.2;
    rope.position.set(x, 1.45 + (rng() - 0.5) * 0.06, z);
    group.add(rope);
  }
  // Balok silang (dua balok seperti v1).
  for (let i = 0; i < 2; i++) {
    const beamZ = i ? -2.5 : -1.2;
    const geo = new THREE.BoxGeometry(1.82, 0.16, 0.17, 4, 1, 1);
    ownedGeometries.push(geo);
    // Sedikit aus pada balok.
    const pos = geo.getAttribute("position");
    for (let v = 0; v < pos.count; v++) {
      pos.setY(v, pos.getY(v) + (rng() - 0.5) * 0.006);
      pos.setX(v, pos.getX(v) + (rng() - 0.5) * 0.004);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const beam = new THREE.Mesh(geo, woodMat);
    beam.position.set(2.78, 1.52, beamZ);
    beam.rotation.y = (rng() - 0.5) * 0.01;
    group.add(beam);
  }

  // Papan dek dengan lebar/celah bervariasi dan sedikit lengkung.
  const specs = makePlankSpecs();
  let cursorX = 2.78 - (0.195 * 9) / 2; // mulai kira-kira sama dengan v1
  // Hitung total lebar aktual lalu pusatkan agar footprint tetap sama.
  const totalWidth = specs.reduce((sum, s, idx) => sum + s.width + (idx < specs.length - 1 ? s.gap : 0), 0);
  cursorX = 2.78 - totalWidth / 2;

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]!;
    const geo = new THREE.BoxGeometry(spec.width, 0.12, 1.86, 1, 1, 6);
    ownedGeometries.push(geo);
    displacePlank(geo, spec.sag, 100 + i * 13);

    const mat = woodMat.clone();
    ownedMaterials.push(mat);
    mat.color = new THREE.Color("#b79d7a").multiplyScalar(spec.tint);
    mat.map = woodTex;

    const plank = new THREE.Mesh(geo, mat);
    const x = cursorX + spec.width / 2;
    plank.position.set(x, 1.68 + (rng() - 0.5) * 0.012, -1.85);
    plank.rotation.y = spec.tilt;
    plank.rotation.z = (rng() - 0.5) * 0.01;
    plank.rotation.x = (rng() - 0.5) * 0.008;
    plank.name = `O-PIER-V3-PLANK-${i}`;
    group.add(plank);

    // Kepala paku di tiap persilangan balok (2 balok x 2 paku).
    for (const beamZ of [-1.2, -2.5]) {
      for (const side of [-1, 1]) {
        const nailGeo = new THREE.CylinderGeometry(0.018, 0.02, 0.018, 8);
        ownedGeometries.push(nailGeo);
        const nail = new THREE.Mesh(nailGeo, metalMat);
        nail.position.set(x + side * spec.width * 0.22, 1.748, beamZ + (rng() - 0.5) * 0.04);
        nail.rotation.x = (rng() - 0.5) * 0.2;
        nail.rotation.z = (rng() - 0.5) * 0.2;
        group.add(nail);
      }
    }

    cursorX += spec.width + spec.gap;
  }

  // Papan penahan tepi depan/belakang (detail kecil, memperkuat siluet dermaga).
  for (const edge of [-1, 1]) {
    const geo = new THREE.BoxGeometry(totalWidth + 0.04, 0.1, 0.08, 6, 1, 1);
    ownedGeometries.push(geo);
    const pos = geo.getAttribute("position");
    for (let v = 0; v < pos.count; v++) {
      pos.setY(v, pos.getY(v) + (rng() - 0.5) * 0.005);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const fascia = new THREE.Mesh(geo, woodMat);
    fascia.position.set(2.78, 1.63, -1.85 + edge * 0.93);
    group.add(fascia);
  }

  return {
    root: group,
    dispose() {
      for (const geo of ownedGeometries) geo.dispose();
      for (const mat of ownedMaterials) mat.dispose();
      for (const tex of ownedTextures) tex.dispose();
      disposeObject(group);
    },
  };
}
