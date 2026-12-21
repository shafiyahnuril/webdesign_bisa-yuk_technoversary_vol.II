import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

interface GlbOptions {
  upAxis?: "Y" | "Z";
  scale?: number;
}

export async function loadGlb(
  url: string,
  { upAxis = "Y", scale = 1 }: GlbOptions = {},
): Promise<THREE.Group> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GLB gagal dimuat (${response.status}): ${url}`);

  const bytes = await response.arrayBuffer();
  const base = new URL(".", response.url || new URL(url, document.baseURI));
  const gltf = await new GLTFLoader().parseAsync(bytes, base.href);

  const group = new THREE.Group();
  // Ekspor GLB Sculta sudah Y-up dan bersatuan meter. Opsi Z untuk aset yang masih Z-up.
  if (upAxis === "Z") group.rotation.x = -Math.PI / 2;
  group.scale.setScalar(scale);
  group.userData.glbBytes = bytes.byteLength;
  group.add(gltf.scene);
  return group;
}

export function getGlbBytes(root: THREE.Object3D): number | undefined {
  let total: number | undefined;
  root.traverse((object) => {
    const bytes: unknown = object.userData.glbBytes;
    if (typeof bytes === "number") total = (total ?? 0) + bytes;
  });
  return total;
}
