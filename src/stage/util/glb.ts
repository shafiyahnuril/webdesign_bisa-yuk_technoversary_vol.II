import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

function disposeModel(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const bitmaps = new Set<ImageBitmap>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object instanceof THREE.InstancedMesh) object.dispose();
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) {
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) {
      bitmaps.add(texture.image);
    }
    texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
}

export function mountGlb(
  anchor: THREE.Object3D,
  fallback: THREE.Object3D,
  filename: string,
  enabled = true,
): { dispose(): void } {
  let disposed = false;
  let model: THREE.Object3D | undefined;
  if (enabled && typeof document !== "undefined" && import.meta.env.MODE !== "test") {
    const url = `${import.meta.env.BASE_URL}models/${filename}`;
    void new GLTFLoader().loadAsync(url).then(
      ({ scene }) => {
        if (disposed) {
          disposeModel(scene);
          return;
        }
        model = scene;
        anchor.add(scene);
        fallback.visible = false;
      },
      () => {},
    );
  }

  return {
    dispose() {
      disposed = true;
      if (!model) return;
      model.removeFromParent();
      disposeModel(model);
      model = undefined;
    },
  };
}
