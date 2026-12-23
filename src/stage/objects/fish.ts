import * as THREE from "three";
import {
  makeFishBodyPbrSet,
  makeFishEyeTexture,
  makeFishFinPbrSet,
  type FishPbrMaps,
} from "../textures/fish-textures";
import { disposeObject } from "../util/dispose";
import { clamp01, degToRad, lerp } from "../util/math";
import {
  createCaudalFinGeometry,
  createFishBodyGeometry,
  createFishEyesGeometry,
  createMergedBodyFinsGeometry,
  createMergedPectoralFinsGeometry,
} from "./realism-fish";

const MAX_TAIL_RAD = degToRad(25);

interface FishSlot {
  readonly basePos: THREE.Vector3;
  readonly freqX: number;
  readonly freqY: number;
  readonly ampX: number;
  readonly ampY: number;
  readonly phase: number;
  readonly facingDir: number;
  readonly scale: number;
}

const DEFAULT_FISH_SLOTS: readonly FishSlot[] = [
  {
    basePos: new THREE.Vector3(-0.35, 0.25, 0.25),
    freqX: 1.4,
    freqY: 2.1,
    ampX: 0.35,
    ampY: 0.18,
    phase: 0.0,
    facingDir: 1,
    scale: 1.04,
  },
  {
    basePos: new THREE.Vector3(-1.7, 0.55, -0.55),
    freqX: 1.2,
    freqY: 1.8,
    ampX: 0.28,
    ampY: 0.16,
    phase: 2.1,
    facingDir: 1,
    scale: 0.92,
  },
  {
    basePos: new THREE.Vector3(1.65, -0.05, -0.25),
    freqX: 1.5,
    freqY: 1.9,
    ampX: 0.3,
    ampY: 0.15,
    phase: 4.2,
    facingDir: -1,
    scale: 0.96,
  },
];

export interface FishInstance {
  readonly root: THREE.Group;
  readonly tailPivot: THREE.Group;
  readonly slotIndex: number;
  getMouthWorldPosition(out?: THREE.Vector3): THREE.Vector3;
}

interface InternalFish extends FishInstance {
  readonly pectorals: THREE.Mesh;
}

/**
 * Sekawanan ikan pelagis/karang realistis (O-FISH): 3 ekor desktop / 2 portrait,
 * tubuh fusiform bersisik sikloid perak-slate dengan lekuk operkulum insang,
 * sirip ekor bercabang dan sirip punggung/anal/perut/dada tembus cahaya berjari-jari,
 * mata mengilap beriris perak, serta renang alami dengan pitch, roll, dan kayuhan sirip.
 */
export class FishSchool {
  readonly group = new THREE.Group();
  readonly fishes: FishInstance[] = [];

  private readonly internalFishes: InternalFish[] = [];
  private readonly bodyMat: THREE.MeshPhysicalMaterial;
  private readonly finMat: THREE.MeshPhysicalMaterial;
  private readonly eyeMat: THREE.MeshPhysicalMaterial;
  private readonly bodyMaps: FishPbrMaps;
  private readonly finMaps: FishPbrMaps;
  private readonly eyeMap: THREE.CanvasTexture | null;
  private readonly bodyGeom: THREE.BufferGeometry;
  private readonly tailGeom: THREE.BufferGeometry;
  private readonly bodyFinsGeom: THREE.BufferGeometry;
  private readonly pectoralsGeom: THREE.BufferGeometry;
  private readonly eyesGeom: THREE.BufferGeometry;
  private readonly localMouth = new THREE.Vector3(0.94, -0.02, 0);

  constructor(parent: THREE.Object3D, isPortrait = false) {
    this.group.name = "O-FISH-SCHOOL";
    parent.add(this.group);

    this.bodyMaps = makeFishBodyPbrSet(256);
    this.finMaps = makeFishFinPbrSet(192);
    this.eyeMap = makeFishEyeTexture(128);

    this.bodyMat = new THREE.MeshPhysicalMaterial({
      color: "#FFFFFF",
      map: this.bodyMaps.map,
      normalMap: this.bodyMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.bodyMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.34,
      clearcoat: 0.55,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 1,
    });

    this.finMat = new THREE.MeshPhysicalMaterial({
      color: "#D4E4F4",
      map: this.finMaps.map,
      normalMap: this.finMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.28,
      metalness: 0.06,
      clearcoat: 0.3,
      clearcoatRoughness: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
      forceSinglePass: true,
      envMapIntensity: 0.95,
      transparent: true,
      opacity: 0.86,
    });

    this.eyeMat = new THREE.MeshPhysicalMaterial({
      color: "#FFFFFF",
      map: this.eyeMap,
      roughness: 0.06,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.6,
      transparent: true,
      opacity: 1,
    });

    this.bodyGeom = createFishBodyGeometry();
    this.tailGeom = createCaudalFinGeometry();
    this.bodyFinsGeom = createMergedBodyFinsGeometry();
    this.pectoralsGeom = createMergedPectoralFinsGeometry();
    this.eyesGeom = createFishEyesGeometry();

    const count = isPortrait ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const root = new THREE.Group();
      root.name = `O-FISH-${i}`;

      // Indeks 0 wajib tetap mesh badan agar kontrak tes dan pembacaan material kompatibel
      const body = new THREE.Mesh(this.bodyGeom, this.bodyMat);

      const tailPivot = new THREE.Group();
      tailPivot.position.set(-0.88, 0, 0);
      const tailMesh = new THREE.Mesh(this.tailGeom, this.finMat);
      tailPivot.add(tailMesh);

      const bodyFins = new THREE.Mesh(this.bodyFinsGeom, this.finMat);

      const pectorals = new THREE.Mesh(this.pectoralsGeom, this.finMat);
      pectorals.position.set(0.28, -0.14, 0);

      const eyes = new THREE.Mesh(this.eyesGeom, this.eyeMat);

      root.add(body, tailPivot, bodyFins, pectorals, eyes);
      const slot = DEFAULT_FISH_SLOTS[i]!;
      root.position.copy(slot.basePos);
      root.scale.setScalar(slot.scale);
      if (slot.facingDir < 0) root.rotation.y = Math.PI;
      this.group.add(root);

      const fish: InternalFish = {
        root,
        tailPivot,
        pectorals,
        slotIndex: i,
        getMouthWorldPosition: (out = new THREE.Vector3()) => {
          root.updateWorldMatrix(true, false);
          return out.copy(this.localMouth).applyMatrix4(root.matrixWorld);
        },
      };
      this.internalFishes.push(fish);
      this.fishes.push(fish);
    }
  }

  setOpacity(opacity: number): void {
    const a = clamp01(opacity);
    this.bodyMat.opacity = a;
    this.finMat.opacity = a * 0.86;
    this.eyeMat.opacity = a;
    this.group.visible = a > 0.002;
  }

  /**
   * Memperbarui renang Lissajous yang hidup (pitch vertikal mengikuti lintasan,
   * body yaw berlawanan fase ekor, roll halus, dan kayuhan sirip dada) serta
   * transisi match-cut ikan utama menuju orientasi filet di piring.
   */
  update(swimTime: number, matchCutMix = 0): void {
    const mc = clamp01(matchCutMix);
    for (let i = 0; i < this.internalFishes.length; i++) {
      const fish = this.internalFishes[i]!;
      const slot = DEFAULT_FISH_SLOTS[fish.slotIndex]!;

      const lx = slot.basePos.x + Math.sin(swimTime * slot.freqX + slot.phase) * slot.ampX;
      const ly = slot.basePos.y + Math.sin(swimTime * slot.freqY + slot.phase * 1.3) * slot.ampY;
      const lz = slot.basePos.z + Math.cos(swimTime * 0.9 + slot.phase) * 0.18;

      // Turunan kecepatan vertikal untuk kemiringan hidung alami (pitch) saat naik/turun
      const vy = Math.cos(swimTime * slot.freqY + slot.phase * 1.3) * slot.ampY * slot.freqY;
      const tailPhase = swimTime * 5.2 + slot.phase;
      const tailSwing = Math.sin(tailPhase);

      // Reaksi kepala ringan berlawanan arah dorongan ekor (gerak renang karangiform)
      const swimYaw = -tailSwing * 0.065 + Math.sin(swimTime * 0.8 + slot.phase) * 0.1;
      const swimPitch = THREE.MathUtils.clamp(vy * 0.42, -0.2, 0.2);
      const swimRoll = Math.cos(tailPhase * 0.5) * 0.075;

      if (i === 0 && mc > 0) {
        // Match cut: ikan utama mendekat ke tengah dan merata sejajar orientasi filet
        fish.root.position.set(lerp(lx, 0, mc), lerp(ly, 0.2, mc), lerp(lz, 0, mc));
        fish.root.rotation.set(
          lerp(swimRoll, -Math.PI * 0.45, mc),
          lerp((slot.facingDir < 0 ? Math.PI : 0) + swimYaw, 0, mc),
          lerp(swimPitch, 0, mc),
        );
        const s = lerp(slot.scale, 1.32, mc);
        fish.root.scale.set(s, s, s);
      } else {
        fish.root.position.set(lx, ly, lz);
        const yawBase = slot.facingDir < 0 ? Math.PI : 0;
        fish.root.rotation.set(swimRoll, yawBase + swimYaw, swimPitch);
        const sideScale = slot.scale * (1 - mc * 0.25);
        fish.root.scale.set(sideScale, sideScale, sideScale);
      }

      fish.tailPivot.rotation.y = tailSwing * MAX_TAIL_RAD * (1 - mc * 0.72);
      // Kayuhan lembut sirip dada menjaga keseimbangan tubuh
      fish.pectorals.rotation.z = Math.sin(tailPhase * 0.75 + 0.9) * 0.14 * (1 - mc * 0.8);
      fish.pectorals.rotation.x = Math.cos(tailPhase * 0.75) * 0.08 * (1 - mc * 0.8);
    }
  }

  getAttractTargets(targets: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3]): void {
    for (let i = 0; i < 3; i++) {
      const fish = this.fishes[i] ?? this.fishes[0];
      if (fish) {
        fish.getMouthWorldPosition(targets[i]!);
      }
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    disposeObject(this.group);
    this.bodyMaps.dispose();
    this.finMaps.dispose();
    this.eyeMap?.dispose();
  }
}
