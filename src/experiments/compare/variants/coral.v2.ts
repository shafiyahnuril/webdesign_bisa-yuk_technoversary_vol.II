import type { Object3D } from "three";
import { disposeObject } from "../../../stage/util/dispose";
import { loadGlb } from "../glb";

// Varian v2: gaya clay low-poly murni dari Sculta (tanpa modifikasi vertex maupun penimpaan material).
export async function build(): Promise<{ root: Object3D; dispose(): void }> {
  const root = await loadGlb("/models/compare/coral.v2.glb");
  root.name = "O-CORAL-V2";
  return {
    root,
    dispose() {
      disposeObject(root);
    },
  };
}
