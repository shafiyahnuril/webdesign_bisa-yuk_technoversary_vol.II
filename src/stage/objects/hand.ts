import * as THREE from "three";
import type { QualityConfig, QualityTier } from "../quality";
import type { SharedObjectHandle } from "../stage";
import { makeSkinSurfaceSet } from "../textures/pbr-maps";
import { clamp01, degToRad, lerp } from "../util/math";
import { makeGripGeometry } from "./realism-hand";

export { HAND_COLOR } from "./realism-hand";
export type HandPoseName = "OPEN" | "GRIP" | "RELEASE" | "THROW";

export const HAND_DIMENSIONS = {
  palmWidth: 0.85,
  palmHeight: 0.95,
  palmThickness: 0.34,
  palmRadius: 0.12,
  fingerProxLength: 0.36,
  fingerProxRadius: 0.085,
  fingerDistLength: 0.29,
  fingerDistRadius: 0.075,
  thumbProxLength: 0.32,
  thumbDistLength: 0.27,
  thumbAngleDeg: 40,
  forearmRadius: 0.2,
  forearmLength: 3.8,
} as const;

export interface FingerRig {
  readonly proximal: THREE.Group;
  readonly distal: THREE.Group;
  readonly distalTip: THREE.Object3D;
}

interface ArticulatedDigit extends FingerRig {
  readonly middle: THREE.Group | null;
  readonly bones: readonly THREE.Bone[];
}

type Flexion = readonly [proximal: number, middle: number, distal: number];
type PoseSpec = {
  readonly fingers: Flexion;
  readonly thumb: Flexion;
  readonly spread: number;
  readonly wrist: number;
};

// Sudut adalah selisih dari posisi genggam; ruas membuka ke arah luar botol.
const POSES: Record<HandPoseName, PoseSpec> = {
  OPEN: { fingers: [25, 24, 18], thumb: [-31, 0, -24], spread: 0.2, wrist: 0 },
  GRIP: { fingers: [0, 0, 0], thumb: [0, 0, 0], spread: 0, wrist: 0 },
  RELEASE: { fingers: [28, 29, 20], thumb: [-36, 0, -26], spread: 0.32, wrist: 10 },
  THROW: { fingers: [4, 5, 6], thumb: [-7, 0, -6], spread: 0.035, wrist: -25 },
};

function createDigit(wrist: THREE.Group, joints: THREE.Vector3[], index: number): ArticulatedDigit {
  const prefix = index < 4 ? `f${index + 1}` : "thumb";
  const pivots = joints.slice(0, -1).map((joint, row) => {
    const pivot = new THREE.Group();
    pivot.name = `${prefix}_joint_${row + 1}`;
    pivot.position.copy(joint);
    if (row > 0) pivot.position.sub(joints[row - 1]!);
    return pivot;
  });
  const bones = pivots.map((pivot, row) => {
    (pivots[row - 1] ?? wrist).add(pivot);
    const bone = new THREE.Bone();
    pivot.add(bone);
    return bone;
  });
  const distal = pivots[pivots.length - 1]!;
  const distalTip = new THREE.Object3D();
  distalTip.name = `${prefix}_tip`;
  distalTip.position.copy(joints[joints.length - 1]!).sub(joints[joints.length - 2]!);
  distal.add(distalTip);

  return {
    proximal: pivots[0]!,
    middle: pivots.length === 3 ? pivots[1]! : null,
    distal,
    distalTip,
    bones,
  };
}

export class Hand implements SharedObjectHandle {
  readonly group = new THREE.Group();
  readonly wristPivot = new THREE.Group();
  readonly palmMesh: THREE.SkinnedMesh;
  readonly forearmMesh: THREE.Mesh;
  readonly palmAnchor = new THREE.Group();
  readonly fingers: readonly ArticulatedDigit[];
  readonly thumb: ArticulatedDigit;

  private readonly nails: THREE.SkinnedMesh;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly nailMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.51,
  });
  private readonly skinSet = makeSkinSurfaceSet(128);
  private readonly skeleton: THREE.Skeleton;
  private tier: QualityTier | null = null;

  constructor(parent: THREE.Object3D) {
    this.group.name = "O-HAND";
    this.wristPivot.name = "O-HAND-WRIST";
    this.palmAnchor.name = "O-HAND-PALM-ANCHOR";
    this.palmAnchor.position.set(-0.5, -0.4, 0);

    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalScale: new THREE.Vector2(0.17, 0.17),
      roughness: 0.84,
      envMapIntensity: 0.42,
    });
    const { skin, nails, forearm, joints } = makeGripGeometry();
    this.palmMesh = new THREE.SkinnedMesh(skin, this.material);
    this.palmMesh.name = "palm";
    this.forearmMesh = new THREE.Mesh(forearm, this.material);
    this.forearmMesh.name = "forearm";
    this.nails = new THREE.SkinnedMesh(nails, this.nailMaterial);
    this.nails.name = "nails";
    this.palmMesh.frustumCulled = false;
    this.nails.frustumCulled = false;

    const forearmBone = new THREE.Bone();
    const wristBone = new THREE.Bone();
    this.wristPivot.add(wristBone, this.palmAnchor);
    this.group.add(forearmBone, this.wristPivot, this.forearmMesh, this.palmMesh, this.nails);
    const digits = joints.map((digit, index) => createDigit(this.wristPivot, digit, index));
    this.fingers = digits.slice(0, 4);
    this.thumb = digits[4]!;

    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton([
      forearmBone,
      wristBone,
      ...digits.flatMap(({ bones }) => bones),
    ]);
    const bindMatrix = new THREE.Matrix4();
    this.palmMesh.bind(this.skeleton, bindMatrix);
    this.nails.bind(this.skeleton, bindMatrix);
    this.setQuality({ tier: "high" });
    parent.add(this.group);
    this.reset();
    this.group.visible = false;
  }

  setPose(from: HandPoseName, to: HandPoseName, progress01: number): void {
    const blend = clamp01(progress01);
    const start = POSES[from];
    const end = POSES[to];
    const spread = lerp(start.spread, end.spread, blend);

    this.fingers.forEach((digit, index) => {
      const size = [0.95, 1, 0.93, 0.83][index]!;
      digit.proximal.rotation.y = degToRad(lerp(start.fingers[0], end.fingers[0], blend) * size);
      digit.proximal.rotation.z = (index - 1.4) * spread;
      digit.middle!.rotation.y = degToRad(lerp(start.fingers[1], end.fingers[1], blend) * size);
      digit.distal.rotation.y = degToRad(lerp(start.fingers[2], end.fingers[2], blend) * size);
    });
    this.thumb.proximal.rotation.y = degToRad(lerp(start.thumb[0], end.thumb[0], blend));
    this.thumb.proximal.rotation.z = spread * 0.36;
    this.thumb.distal.rotation.y = degToRad(lerp(start.thumb[2], end.thumb[2], blend));
    this.wristPivot.rotation.z = degToRad(lerp(start.wrist, end.wrist, blend));
  }

  setQuality({ tier }: Pick<QualityConfig, "tier">): void {
    if (this.tier === tier) return;
    this.tier = tier;
    this.material.normalMap = tier === "low" ? null : (this.skinSet.normalMap ?? null);
    this.material.roughnessMap = tier === "high" ? (this.skinSet.roughnessMap ?? null) : null;
    this.material.needsUpdate = true;
  }

  setScaleFactor(scale: number): void {
    this.group.scale.setScalar(scale);
    this.palmAnchor.position.set(-0.5 / scale, -0.4 / scale, 0);
  }

  reset(): void {
    this.group.visible = true;
    this.group.position.set(4, -2.2, 0);
    this.group.rotation.set(0, 0, 0);
    this.setScaleFactor(1);
    this.wristPivot.position.set(0, 0, 0);
    this.wristPivot.rotation.set(0, 0, 0);
    this.setPose("OPEN", "OPEN", 0);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.palmMesh.geometry.dispose();
    this.forearmMesh.geometry.dispose();
    this.nails.geometry.dispose();
    this.skeleton.dispose();
    this.material.dispose();
    this.nailMaterial.dispose();
    this.skinSet.dispose();
  }
}
