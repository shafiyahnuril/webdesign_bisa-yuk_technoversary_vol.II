import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountGlb } from "./glb";

function mockScene() {
  const scene = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const texture = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ map: texture });
  scene.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
  const disposed = [geometry, texture, material].map((resource) => vi.spyOn(resource, "dispose"));
  return { asset: { scene } as GLTF, disposed };
}

describe("mountGlb", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("tidak mencoba memuat model di jsdom atau ketika dinonaktifkan", () => {
    const load = vi.spyOn(GLTFLoader.prototype, "loadAsync");
    const anchor = new THREE.Group();
    const fallback = new THREE.Group();
    mountGlb(anchor, fallback, "test.glb").dispose();
    vi.stubEnv("MODE", "production");
    mountGlb(anchor, fallback, "test.glb", false).dispose();
    expect(load).not.toHaveBeenCalled();
    expect(fallback.visible).toBe(true);
  });

  it("menyisakan cadangan sampai model tiba lalu membebaskan sumber daya bersama sekali", async () => {
    vi.stubEnv("MODE", "production");
    vi.stubEnv("BASE_URL", "./");
    const { asset, disposed } = mockScene();
    const load = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockResolvedValue(asset);
    const anchor = new THREE.Group();
    const fallback = new THREE.Group();
    anchor.add(fallback);
    const model = mountGlb(anchor, fallback, "test.glb");

    expect(load).toHaveBeenCalledWith("./models/test.glb");
    expect(fallback.visible).toBe(true);
    await Promise.resolve();
    expect(fallback.visible).toBe(false);
    expect(asset.scene.parent).toBe(anchor);

    model.dispose();
    model.dispose();
    expect(asset.scene.parent).toBeNull();
    for (const spy of disposed) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("menjaga cadangan jika permintaan gagal atau sudah dibatalkan sebelum selesai", async () => {
    vi.stubEnv("MODE", "production");
    const { asset, disposed } = mockScene();
    vi.spyOn(GLTFLoader.prototype, "loadAsync")
      .mockRejectedValueOnce(new Error("404"))
      .mockResolvedValueOnce(asset);
    const anchor = new THREE.Group();
    const fallback = new THREE.Group();
    mountGlb(anchor, fallback, "missing.glb");
    mountGlb(anchor, fallback, "late.glb").dispose();
    await Promise.resolve();
    expect(fallback.visible).toBe(true);
    expect(asset.scene.parent).toBeNull();
    for (const spy of disposed) expect(spy).toHaveBeenCalledTimes(1);
  });
});
