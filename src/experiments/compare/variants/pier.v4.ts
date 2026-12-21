import type { Object3D } from "three";
import { disposeObject } from "../../../stage/util/dispose";
import { loadGlb } from "../glb";

export async function build(): Promise<{ root: Object3D; dispose(): void }> {
  // Geometri berasal dari Sculta (pier.v4.sculta) yang diekspor ke GLB.
  // Penataan material/vertex tidak diubah di kode; hanya pemuatan dan grup root.
  const root = await loadGlb("/models/compare/pier.v4.glb");
  root.name = "O-PIER-V4";
  return {
    root,
    dispose() {
      disposeObject(root);
    },
  };
}
