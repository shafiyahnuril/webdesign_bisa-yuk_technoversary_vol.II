import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { sampleHull, type WaterSurfaceSampler } from "./buoyancy";

/** Air tiruan: tinggi = fungsi (x, z), normal tegak lurus bidang miring ringan. */
function fakeWater(height: (x: number, z: number) => number): WaterSurfaceSampler {
  return {
    sampleHeightAndNormal(x, z, out = new THREE.Vector3()) {
      const e = 0.01;
      const dx = (height(x + e, z) - height(x - e, z)) / (2 * e);
      const dz = (height(x, z + e) - height(x, z - e)) / (2 * e);
      out.set(-dx, 1, -dz).normalize();
      return { y: height(x, z), normal: out };
    },
  };
}

describe("sampleHull", () => {
  it("mengembalikan tinggi yang sama pada air datar dengan normal tegak", () => {
    const n = new THREE.Vector3();
    const y = sampleHull(
      fakeWater(() => 0.3),
      1,
      2,
      0.8,
      n,
    );
    expect(y).toBeCloseTo(0.3, 6);
    expect(n.y).toBeCloseTo(1, 6);
  });

  it("meredam ombak yang lebih pendek dari badan botol", () => {
    const n = new THREE.Vector3();
    // Gelombang sinus dengan periode 0,8 unit (jauh lebih pendek dari badan ±2 unit)
    const shortWave = (x: number) => 0.4 * Math.sin((x / 0.8) * Math.PI * 2);
    const single = Math.abs(shortWave(0.2));
    const hull = Math.abs(
      sampleHull(
        fakeWater((x) => shortWave(x)),
        0.2,
        0,
        0.8,
        n,
      ),
    );
    expect(hull).toBeLessThan(single * 0.5);
  });

  it("tetap mengikuti ombak panjang", () => {
    const n = new THREE.Vector3();
    const longWave = (x: number) => 0.4 * Math.sin((x / 12) * Math.PI * 2);
    const y = sampleHull(
      fakeWater((x) => longWave(x)),
      3,
      0,
      0.8,
      n,
    );
    expect(y).toBeCloseTo(longWave(3), 1);
  });
});
