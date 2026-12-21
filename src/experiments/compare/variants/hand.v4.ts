import { Object3D } from "three";
import { disposeObject } from "../../../stage/util/dispose";
import { loadGlb } from "../glb";

export const grip = new Object3D();
grip.position.set(-0.5, -0.4, 0);

export async function build(): Promise<{ root: Object3D; dispose(): void }> {
  const root = await loadGlb(`${import.meta.env.BASE_URL}models/compare/hand.v4.glb`);
  root.add(grip);
  return {
    root,
    dispose() {
      root.removeFromParent();
      disposeObject(root);
    },
  };
}
