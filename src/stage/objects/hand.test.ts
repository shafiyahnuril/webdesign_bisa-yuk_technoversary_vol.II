import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { Hand, HAND_DIMENSIONS } from "./hand";

function triangleCount(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const g = obj.geometry;
      tris += g.index ? g.index.count / 3 : (g.getAttribute("position")?.count ?? 0) / 3;
    }
  });
  return tris;
}

describe("O-HAND (kulit prosedural berartikulasi)", () => {
  it("memiliki dimensi telapak 0.85x0.95x0.34, 4 jari + ibu jari + lengan bawah, dan <= 3500 segitiga", () => {
    const scene = new THREE.Scene();
    const hand = new Hand(scene);

    expect(hand.group.visible).toBe(false);
    expect(HAND_DIMENSIONS.palmWidth).toBeCloseTo(0.85, 5);
    expect(HAND_DIMENSIONS.palmHeight).toBeCloseTo(0.95, 5);
    expect(HAND_DIMENSIONS.palmThickness).toBeCloseTo(0.34, 5);
    expect(hand.fingers).toHaveLength(4);
    expect(hand.palmMesh).toBeInstanceOf(THREE.SkinnedMesh);
    expect(hand.palmMesh.geometry.hasAttribute("skinWeight")).toBe(true);
    expect(hand.group.getObjectByName("nails")).toBeInstanceOf(THREE.SkinnedMesh);
    expect(triangleCount(hand.group)).toBeLessThanOrEqual(3500);

    hand.dispose();
  });

  it("berinterpolasi mulus antar 4 pose dan jari GRIP tidak menembus botol r=0.328", () => {
    const scene = new THREE.Scene();
    const hand = new Hand(scene);

    hand.setPose("OPEN", "GRIP", 0);
    const openAngle = hand.fingers[0]!.proximal.rotation.y;
    const middleAngle = hand.fingers[0]!.middle!.rotation.y;
    hand.setPose("OPEN", "GRIP", 0.5);
    expect(hand.fingers[0]!.middle!.rotation.y).toBeCloseTo(middleAngle * 0.5);

    hand.setPose("OPEN", "GRIP", 1);
    const gripAngle = hand.fingers[0]!.proximal.rotation.y;
    expect(gripAngle).not.toBeCloseTo(openAngle, 3);

    // Pastikan semua sendi jari pada pose GRIP berada di luar dinding botol r=0.328
    hand.group.position.set(1.1, 0.4, 0);
    hand.group.updateMatrixWorld(true);
    const bottleAxis = new THREE.Vector3();
    hand.palmAnchor.getWorldPosition(bottleAxis);

    const jointWorld = new THREE.Vector3();
    for (const finger of hand.fingers) {
      const bearings = [finger.proximal, finger.middle!, finger.distal, finger.distalTip].map(
        (joint) => {
          joint.getWorldPosition(jointWorld).sub(bottleAxis);
          expect(Math.hypot(jointWorld.x, jointWorld.z)).toBeGreaterThanOrEqual(0.328);
          return Math.atan2(jointWorld.z, jointWorld.x);
        },
      );
      expect(bearings[3]! - bearings[0]!).toBeGreaterThan(0.9);
    }

    hand.setPose("THROW", "RELEASE", 0.5);
    hand.reset();
    hand.dispose();
  });

  it("melepas peta normal saat LOW dan membuang skeleton ketika dispose", () => {
    const hand = new Hand(new THREE.Scene());
    const dispose = vi.spyOn(hand.palmMesh.skeleton, "dispose");
    hand.setQuality({ tier: "low" });
    const material = hand.palmMesh.material as THREE.MeshStandardMaterial;
    expect(material.normalMap).toBeNull();
    expect(material.roughnessMap).toBeNull();
    hand.dispose();
    expect(dispose).toHaveBeenCalledOnce();
  });
});
