import * as THREE from "three";
import { disposeObject } from "../../../stage/util/dispose";
import { loadGlb } from "../glb";
import {
  makeBrainCoralPbrSet,
  makeReefRockPbrSet,
  makeSeabedSandPbrSet,
  makeStaghornPbrSet,
  makeTableCoralPbrSet,
} from "../realism/coral/textures";

/**
 * Varian v4: realisme natural berbasis geometri, UV LSCM, tangen MikkTSpace, dan
 * gradien warna pangkal-ke-ujung (COLOR_0) asli dari Sculta.
 *
 * Penimpaan material yang dicatat (keterbatasan Sculta):
 * Sculta belum mendukung pembuatan/ekspor tekstur gambar prosedural (normalMap/roughnessMap)
 * di dalam berkas .sculta/.glb, sehingga peta normal dan roughness mikro-pori polip, alur,
 * batu kapur, dan riak pasir dipasang pada material GLB di sisi Three.js dengan memanfaatkan
 * koordinat UV hasil `unwrap()` Sculta. Geometri, vertex, dan warna `vcolor` tidak diubah.
 */
export async function build(): Promise<{ root: THREE.Object3D; dispose(): void }> {
  const root = await loadGlb("/models/compare/coral.v4.glb");
  root.name = "O-CORAL-V4";

  const stagMaps = makeStaghornPbrSet(512);
  const brainMaps = makeBrainCoralPbrSet(512);
  const tableMaps = makeTableCoralPbrSet(512);
  const rockMaps = makeReefRockPbrSet(256);
  const sandMaps = makeSeabedSandPbrSet(512);

  // Pasang normalMap & roughnessMap saja; albedo & vcolor tetap 100% dari GLB Sculta
  const applySurfaceDetail = (material: THREE.Material) => {
    if (!(material instanceof THREE.MeshStandardMaterial)) return;
    if (material.name.startsWith("coral_real_stag_")) {
      material.normalMap = stagMaps.normalMap;
      material.roughnessMap = stagMaps.roughnessMap;
      material.normalScale.set(0.85, 0.85);
      material.roughness = 1;
      material.needsUpdate = true;
    } else if (material.name.startsWith("coral_real_brain_")) {
      material.normalMap = brainMaps.normalMap;
      material.roughnessMap = brainMaps.roughnessMap;
      material.normalScale.set(0.95, 0.95);
      material.roughness = 1;
      material.needsUpdate = true;
    } else if (material.name.startsWith("coral_real_table_")) {
      material.normalMap = tableMaps.normalMap;
      material.roughnessMap = tableMaps.roughnessMap;
      material.normalScale.set(0.8, 0.8);
      material.roughness = 1;
      material.needsUpdate = true;
    } else if (material.name === "coral_real_rock") {
      material.normalMap = rockMaps.normalMap;
      material.roughnessMap = rockMaps.roughnessMap;
      material.normalScale.set(0.65, 0.65);
      material.roughness = 1;
      material.needsUpdate = true;
    } else if (material.name === "reef_seabed_real") {
      material.normalMap = sandMaps.normalMap;
      material.roughnessMap = sandMaps.roughnessMap;
      material.normalScale.set(0.55, 0.55);
      material.roughness = 1;
      material.needsUpdate = true;
    }
  };

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (Array.isArray(object.material)) {
      object.material.forEach(applySurfaceDetail);
    } else if (object.material) {
      applySurfaceDetail(object.material);
    }
  });

  return {
    root,
    dispose() {
      disposeObject(root);
      stagMaps.dispose();
      brainMaps.dispose();
      tableMaps.dispose();
      rockMaps.dispose();
      sandMaps.dispose();
    },
  };
}
