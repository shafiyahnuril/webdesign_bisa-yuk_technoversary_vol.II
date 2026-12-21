import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BIN_DIMENSIONS, BIN_SPECS } from "../../../stage/objects/bins";
import { makeBinLabel, type BinLabel } from "../../../stage/textures/label";
import { disposeObject } from "../../../stage/util/dispose";

function makeRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function makePlasticTexture(baseHex: string, seed: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kanvas tekstur plastik tidak tersedia");

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const rng = makeRng(seed);
  // Noise halus untuk kesan plastik cetakan.
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rng() - 0.5) * 10;
    data[i] = Math.max(0, Math.min(255, data[i]! + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1]! + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2]! + n));
  }
  ctx.putImageData(image, 0, 0);

  // Goresan/keausan sangat halus.
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  for (let i = 0; i < 18; i++) {
    ctx.lineWidth = 0.5 + rng() * 1;
    ctx.beginPath();
    const y = rng() * canvas.height;
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y + (rng() - 0.5) * 12);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(0,0,0,0.035)";
  for (let i = 0; i < 18; i++) {
    ctx.lineWidth = 0.5 + rng() * 1;
    ctx.beginPath();
    const x = rng() * canvas.width;
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (rng() - 0.5) * 10, canvas.height);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1.5, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export async function build(): Promise<{ root: THREE.Object3D; dispose(): void }> {
  const group = new THREE.Group();
  group.name = "O-BINS-V3";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const makeBin = (kind: BinLabel): THREE.Group => {
    const spec = BIN_SPECS[kind];
    const bin = new THREE.Group();
    bin.name = `Bin_${kind}_V3`;
    bin.position.set(spec.x, 0, 0);

    const bodyTex = makePlasticTexture(spec.bodyColor, spec.x * 100 + 11);
    const lidTex = makePlasticTexture(spec.lidColor, spec.x * 100 + 29);
    textures.push(bodyTex, lidTex);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: bodyTex,
      roughness: 0.58,
      metalness: 0.04,
    });
    const lidMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: lidTex,
      roughness: 0.52,
      metalness: 0.04,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: "#1a242b",
      roughness: 0.42,
      metalness: 0.55,
    });
    const innerMat = new THREE.MeshStandardMaterial({
      color: "#0a141a",
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    materials.push(bodyMat, lidMat, darkMat, innerMat);

    // Badan utama: sudut membulat bermakna.
    const bodyGeo = new RoundedBoxGeometry(
      BIN_DIMENSIONS.width,
      BIN_DIMENSIONS.height,
      BIN_DIMENSIONS.depth,
      5,
      BIN_DIMENSIONS.radius,
    );
    geometries.push(bodyGeo);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = BIN_DIMENSIONS.height * 0.5;
    bin.add(body);

    // Bibir atas (rim) sebagai cetakan terpisah.
    const rimGeo = new RoundedBoxGeometry(
      BIN_DIMENSIONS.width + 0.06,
      0.1,
      BIN_DIMENSIONS.depth + 0.06,
      3,
      0.03,
    );
    geometries.push(rimGeo);
    const rim = new THREE.Mesh(rimGeo, darkMat);
    rim.position.y = BIN_DIMENSIONS.height - 0.04;
    bin.add(rim);

    // Alur penguat horizontal di badan (dekorasi cetakan).
    for (const y of [0.55, 0.95, 1.35, 1.75]) {
      const grooveGeo = new THREE.BoxGeometry(BIN_DIMENSIONS.width + 0.01, 0.025, BIN_DIMENSIONS.depth + 0.01);
      geometries.push(grooveGeo);
      const groove = new THREE.Mesh(grooveGeo, bodyMat);
      groove.position.y = y;
      groove.scale.set(1, 1, 1);
      bin.add(groove);
    }

    // Panel vertikal tipis (jahitan/cetakan) di sisi depan.
    for (const xOff of [-0.45, 0.45]) {
      const seamGeo = new THREE.BoxGeometry(0.025, 1.8, 0.02);
      geometries.push(seamGeo);
      const seam = new THREE.Mesh(seamGeo, bodyMat);
      seam.position.set(xOff, 1.2, BIN_DIMENSIONS.depth * 0.5 + 0.002);
      bin.add(seam);
    }

    // Bukaan dalam (rongga gelap) agar terlihat realistis.
    const innerGeo = new THREE.BoxGeometry(1.2, 0.02, 0.92);
    geometries.push(innerGeo);
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.position.y = BIN_DIMENSIONS.height - 0.08;
    bin.add(inner);

    // Tutup berengsel dengan celah wajar.
    const lidGroup = new THREE.Group();
    lidGroup.name = `BinLidPivot_${kind}`;
    lidGroup.position.set(0, BIN_DIMENSIONS.height, -BIN_DIMENSIONS.lidDepth * 0.5);
    bin.add(lidGroup);

    const lidGeo = new RoundedBoxGeometry(
      BIN_DIMENSIONS.lidWidth,
      BIN_DIMENSIONS.lidHeight,
      BIN_DIMENSIONS.lidDepth,
      4,
      0.05,
    );
    geometries.push(lidGeo);
    const lid = new THREE.Mesh(lidGeo, lidMat);
    lid.position.set(0, BIN_DIMENSIONS.lidHeight * 0.5, BIN_DIMENSIONS.lidDepth * 0.5);
    lidGroup.add(lid);

    // Tonjolan pegangan tutup di depan.
    const handleGeo = new RoundedBoxGeometry(0.42, 0.05, 0.1, 2, 0.02);
    geometries.push(handleGeo);
    const handle = new THREE.Mesh(handleGeo, darkMat);
    handle.position.set(0, BIN_DIMENSIONS.lidHeight + 0.01, BIN_DIMENSIONS.lidDepth - 0.12);
    lidGroup.add(handle);

    // Engsel belakang (dua barrel).
    for (const xOff of [-0.28, 0.28]) {
      const hingeGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.16, 12);
      geometries.push(hingeGeo);
      const hinge = new THREE.Mesh(hingeGeo, darkMat);
      hinge.rotation.z = Math.PI / 2;
      hinge.position.set(xOff, 0.02, 0.02);
      lidGroup.add(hinge);
    }
    // Pin engsel.
    const pinGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 10);
    geometries.push(pinGeo);
    const pin = new THREE.Mesh(pinGeo, darkMat);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, 0.02, 0.02);
    lidGroup.add(pin);

    // Pedal kaki.
    const pedalGeo = new RoundedBoxGeometry(0.44, 0.06, 0.18, 2, 0.02);
    geometries.push(pedalGeo);
    const pedal = new THREE.Mesh(pedalGeo, darkMat);
    pedal.position.set(0, 0.05, BIN_DIMENSIONS.depth * 0.5 + 0.08);
    pedal.rotation.x = -0.15;
    bin.add(pedal);

    // Kaki/base kecil.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const footGeo = new THREE.CylinderGeometry(0.05, 0.06, 0.05, 10);
        geometries.push(footGeo);
        const foot = new THREE.Mesh(footGeo, darkMat);
        foot.position.set(sx * 0.55, 0.025, sz * 0.4);
        bin.add(foot);
      }
    }

    // Label timbul: panel belakang + stiker label.
    const plateGeo = new RoundedBoxGeometry(1.16, 0.34, 0.02, 2, 0.02);
    geometries.push(plateGeo);
    const plateMat = new THREE.MeshStandardMaterial({ color: "#dfe7ea", roughness: 0.5, metalness: 0.02 });
    materials.push(plateMat);
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(0, 1.45, BIN_DIMENSIONS.depth * 0.5 + 0.015);
    bin.add(plate);

    const labelTex = makeBinLabel(kind);
    textures.push(labelTex);
    const labelMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: labelTex,
      roughness: 0.55,
      metalness: 0.02,
    });
    materials.push(labelMat);
    const labelGeo = new THREE.PlaneGeometry(BIN_DIMENSIONS.labelWidth, BIN_DIMENSIONS.labelHeight);
    geometries.push(labelGeo);
    const label = new THREE.Mesh(labelGeo, labelMat);
    label.position.set(0, 1.45, BIN_DIMENSIONS.depth * 0.5 + 0.028);
    bin.add(label);

    // Bayangan kontak sederhana (disk halus).
    const shadowGeo = new THREE.CircleGeometry(0.95, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    geometries.push(shadowGeo);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: "#000000",
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    materials.push(shadowMat);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.set(0, 0.01, 0.05);
    shadow.scale.set(1, 1, 0.8);
    bin.add(shadow);

    // Keausan halus: sudut kecil tergores (strip gelap tipis di tepi depan atas).
    const scuffGeo = new THREE.BoxGeometry(0.18, 0.015, 0.005);
    geometries.push(scuffGeo);
    const scuffMat = new THREE.MeshStandardMaterial({ color: "#8a9498", roughness: 0.9, metalness: 0.0, transparent: true, opacity: 0.35 });
    materials.push(scuffMat);
    const scuff = new THREE.Mesh(scuffGeo, scuffMat);
    scuff.position.set(0.45, 0.3, BIN_DIMENSIONS.depth * 0.5 + 0.008);
    bin.add(scuff);

    return bin;
  };

  group.add(makeBin("PLASTIK"));
  group.add(makeBin("KERTAS"));
  group.add(makeBin("ORGANIK"));

  return {
    root: group,
    dispose() {
      disposeObject(group);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
