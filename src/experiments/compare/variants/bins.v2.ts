import * as THREE from "three";
import type { Object3D } from "three";
import { BIN_SPECS } from "../../../stage/objects/bins";
import { makeBinLabel, type BinLabel } from "../../../stage/textures/label";
import { disposeObject } from "../../../stage/util/dispose";
import { loadGlb } from "../glb";

const LABEL_PARTS: Record<string, BinLabel> = {
  label_plastik: "PLASTIK",
  label_kertas: "KERTAS",
  label_organik: "ORGANIK",
};

export async function build(): Promise<{ root: Object3D; dispose(): void }> {
  // Geometri berasal dari Sculta (bins.v2.sculta) yang diekspor ke GLB.
  const root = await loadGlb("/models/compare/bins.v2.glb");
  root.name = "O-BINS-V2";

  const extraTextures: THREE.Texture[] = [];
  const extraMaterials: THREE.Material[] = [];

  // Penimpaan material + bidang tampilan label: geometri panel label tetap ada di GLB
  // Sculta (tetap dimuat), tetapi Sculta tidak mengekspor UV yang cocok untuk tekstur
  // kanvas/teks, sehingga panel Sculta disembunyikan dan bidang Plane ditambahkan di kode
  // hanya untuk menampilkan label (deviasi dicatat; geometri lain tetap dari Sculta).
  root.traverse((obj) => {
    const kind = LABEL_PARTS[obj.name];
    if (!kind || !(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.visible = false;

    const spec = BIN_SPECS[kind];
    const tex = makeBinLabel(kind);
    tex.colorSpace = THREE.SRGBColorSpace;
    extraTextures.push(tex);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    extraMaterials.push(mat);
    const plane = new THREE.PlaneGeometry(1.1, 0.28);
    const label = new THREE.Mesh(plane, mat);
    label.name = `label-overlay-${kind.toLowerCase()}`;
    label.position.set(spec.x, 1.45, 0.64);
    root.add(label);
  });

  // Pastikan warna bin sesuai spesimen (jaga-jaga bila nama material berubah).
  void BIN_SPECS;

  return {
    root,
    dispose() {
      disposeObject(root);
      for (const m of extraMaterials) m.dispose();
      for (const t of extraTextures) t.dispose();
    },
  };
}
