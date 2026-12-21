import * as THREE from "three";
import { makeSkinSurfaceSet } from "../../../stage/textures/pbr-maps";
import { disposeObject } from "../../../stage/util/dispose";
import { makeGripGeometry } from "../realism/hand/geometry";

export const grip = new THREE.Object3D();
grip.position.set(-0.5, -0.4, 0);

export async function build(): Promise<{ root: THREE.Object3D; dispose(): void }> {
  const root = new THREE.Group();
  const geometry = makeGripGeometry();
  const skinSurface = makeSkinSurfaceSet(128);
  const skin = new THREE.MeshStandardMaterial({
    vertexColors: true,
    normalMap: skinSurface.normalMap ?? null,
    normalScale: new THREE.Vector2(0.15, 0.15),
    roughnessMap: skinSurface.roughnessMap ?? null,
    roughness: 0.95,
  });
  const nails = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.49 });

  root.add(new THREE.Mesh(geometry.skin, skin), new THREE.Mesh(geometry.nails, nails), grip);
  return {
    root,
    dispose() {
      root.removeFromParent();
      disposeObject(root, { textures: false });
      skinSurface.dispose();
    },
  };
}
