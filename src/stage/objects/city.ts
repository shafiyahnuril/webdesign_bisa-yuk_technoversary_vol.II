import * as THREE from "three";
import { QUALITY_PRESETS, type QualityConfig } from "../quality";
import { makeWindowAtlas } from "../textures/canvas-assets";
import { makeCityConcrete } from "../textures/city-concrete";
import { disposeObject } from "../util/dispose";
import { clamp, clamp01, lerp } from "../util/math";
import { createRng, rngRange } from "../util/rng";
import {
  buildCityBridge,
  buildCityGeometry,
  buildFloatingBag,
  buildFloatingCup,
} from "./realism-city";
import { box, mergeParts, tint } from "./realism-geometry";
import type { WaterSystem } from "./water";

export const TRASH_COUNT_DESKTOP = 28;
export const TRASH_COUNT_COMPACT = 14;

interface TrashItemSpec {
  readonly kind: 0 | 1 | 2;
  readonly localIndex: number;
  readonly baseX: number;
  readonly baseZ: number;
  readonly yaw: number;
  readonly tiltBias: number;
  readonly phase: number;
  readonly driftSpeed: number;
  readonly scale: number;
}

function buildLowBottleGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.02),
    new THREE.Vector2(0.2, 0.48),
    new THREE.Vector2(0.14, 0.68),
    new THREE.Vector2(0.08, 0.8),
    new THREE.Vector2(0.08, 0.92),
    new THREE.Vector2(0.0, 0.92),
  ];
  const geom = new THREE.LatheGeometry(pts, 10);
  geom.rotateZ(Math.PI * 0.48);
  geom.computeBoundingSphere();
  return geom;
}

function createCityMaterial(
  opts: {
    color: THREE.ColorRepresentation;
    roughness?: number;
    transparent?: boolean;
    opacity?: number;
    vertexColors?: boolean;
  },
  lowQuality: boolean,
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  if (!lowQuality) {
    return new THREE.MeshStandardMaterial({ ...opts, depthWrite: !opts.transparent });
  }
  const mat = new THREE.MeshLambertMaterial({
    color: opts.color,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    vertexColors: opts.vertexColors ?? false,
    depthWrite: !opts.transparent,
    side: THREE.FrontSide,
  });
  // Hilangkan fetch PMREM cubeUV pada tier LOW sambil mempertahankan Directional/HemisphereLight + FogExp2
  mat.customProgramCacheKey = () => "rebottle-city-lambert-low";
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_maps>", "");
  };
  return mat;
}

function buildWindowMaterial(
  useAtlas: boolean,
  lowQuality: boolean,
): {
  material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  texture: THREE.CanvasTexture | null;
} {
  if (!useAtlas) {
    return {
      material: createCityMaterial(
        { color: "#3c526b", roughness: 0.82, vertexColors: true },
        lowQuality,
      ),
      texture: null,
    };
  }
  const atlas = makeWindowAtlas();
  return {
    material: new THREE.MeshStandardMaterial({
      color: "#526981",
      roughness: 0.73,
      metalness: 0.09,
      vertexColors: true,
      emissive: new THREE.Color("#8FB0CC"),
      emissiveMap: atlas,
      emissiveIntensity: 0.86,
    }),
    texture: atlas,
  };
}

/**
 * Lingkungan Bab 3 ("Tersesat"): kota 3 lapis seeded(7), tanggul + 40 tiang pagar,
 * jembatan lengkung, dan 28 (14 portrait/LOW) sampah mengambang 3 jenis.
 */
export class CityEnvironment {
  readonly group = new THREE.Group();
  readonly farGroup = new THREE.Group();
  readonly midGroup = new THREE.Group();
  readonly nearGroup = new THREE.Group();
  readonly bridgeGroup = new THREE.Group();
  readonly trashGroup = new THREE.Group();

  readonly farBuildings: THREE.InstancedMesh;
  readonly midBuildings: THREE.InstancedMesh;
  readonly nearBuildings: THREE.InstancedMesh;
  readonly embankmentWall: THREE.Mesh;
  readonly fencePosts: THREE.InstancedMesh;
  readonly trashBags: THREE.InstancedMesh;
  readonly trashCups: THREE.InstancedMesh;
  readonly trashBottles: THREE.InstancedMesh;

  totalTrashCount: number;
  private _visibleTrashCount: number;
  private readonly maxFarCount: number;
  private readonly desktopTrashCap: number;
  private readonly compactTrashCap: number;
  private compactMode: boolean;

  private readonly trashSpecs: TrashItemSpec[] = [];
  private readonly bagCapacity: number;
  private readonly cupCapacity: number;
  private readonly bottleCapacity: number;
  private readonly minTrashVisible: number;
  private readonly windowAtlasTex: THREE.CanvasTexture | null;
  private readonly concreteTex: THREE.DataTexture | null;

  // Objek bantu pakai-ulang (nol alokasi per frame)
  private readonly _mat = new THREE.Matrix4();
  private readonly _pos = new THREE.Vector3();
  private readonly _quat = new THREE.Quaternion();
  private readonly _tiltQuat = new THREE.Quaternion();
  private readonly _scale = new THREE.Vector3();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _normal = new THREE.Vector3(0, 1, 0);
  private readonly _euler = new THREE.Euler();

  constructor(
    parent: THREE.Object3D,
    quality: QualityConfig = QUALITY_PRESETS.high,
    isPortrait = false,
  ) {
    this.group.name = "B3-CITY-ENV";
    parent.add(this.group);

    const lowQuality = quality.tier === "low";
    const compact = isPortrait || lowQuality;
    this.compactMode = compact;
    const farCount = compact ? 30 : 60;
    this.maxFarCount = farCount;
    const midCount = 40;
    const nearCount = 3;
    const fenceCount = 40;
    this.desktopTrashCap = compact ? TRASH_COUNT_COMPACT : TRASH_COUNT_DESKTOP;
    this.compactTrashCap = TRASH_COUNT_COMPACT;
    this.totalTrashCount = this.desktopTrashCap;
    this.minTrashVisible = compact ? 2 : 4;
    this._visibleTrashCount = this.minTrashVisible;

    const rng = createRng(7);

    const farMat = createCityMaterial(
      { color: "#314362", roughness: 0.85, vertexColors: true },
      lowQuality,
    );
    const winSetup = buildWindowMaterial(quality.windowAtlas && !isPortrait, lowQuality);
    this.windowAtlasTex = winSetup.texture;
    const color = new THREE.Color();
    const instanceShade = ["#f0f3ff", "#aab8c9", "#c7e2ec", "#b5c5df", "#ecf7f8"];

    this.farBuildings = new THREE.InstancedMesh(
      buildCityGeometry("tower", compact),
      farMat,
      farCount,
    );
    this.farBuildings.name = "O-CITY-FAR";
    for (let i = 0; i < farCount; i++) {
      const x = -28 + (i / farCount) * 56 + rngRange(rng, -0.4, 0.4);
      const z = -30 + rngRange(rng, -2.5, 2.5);
      const w = rngRange(rng, 1.4, 3.2);
      const h = rngRange(rng, 3.0, 14.0);
      const d = rngRange(rng, 1.4, 2.8);
      this._pos.set(x, -0.35, z);
      this._quat.identity();
      this._scale.set(w, h, d);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.farBuildings.setMatrixAt(i, this._mat);
      this.farBuildings.setColorAt(i, color.set(instanceShade[i % instanceShade.length]!));
    }
    this.farBuildings.instanceMatrix.needsUpdate = true;
    this.farGroup.add(this.farBuildings);

    this.midBuildings = new THREE.InstancedMesh(
      buildCityGeometry("office", compact),
      winSetup.material,
      midCount,
    );
    this.midBuildings.name = "O-CITY-MID";
    for (let i = 0; i < midCount; i++) {
      const x = -23 + (i / midCount) * 46 + rngRange(rng, -0.35, 0.35);
      const z = -16 + rngRange(rng, -1.6, 1.6);
      const w = rngRange(rng, 1.3, 2.7);
      const h = rngRange(rng, 2.4, 9.6);
      const d = rngRange(rng, 1.3, 2.4);
      this._pos.set(x, -0.35, z);
      this._quat.setFromAxisAngle(this._up, Math.sin(i * 2.29) * 0.12);
      this._scale.set(w, h, d);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.midBuildings.setMatrixAt(i, this._mat);
      this.midBuildings.setColorAt(i, color.set(instanceShade[i % instanceShade.length]!));
    }
    this.midBuildings.instanceMatrix.needsUpdate = true;
    this.midGroup.add(this.midBuildings);

    this.nearBuildings = new THREE.InstancedMesh(
      buildCityGeometry("apartments", compact),
      winSetup.material,
      nearCount,
    );
    this.nearBuildings.name = "O-CITY-NEAR";
    const nearXs = [-5.4, 2.8, 7.6];
    for (let i = 0; i < nearCount; i++) {
      const w = rngRange(rng, 2.0, 3.0);
      const h = rngRange(rng, 4.2, 7.4);
      const d = rngRange(rng, 1.8, 2.5);
      this._pos.set(nearXs[i]!, -0.35, -8 + rngRange(rng, -0.4, 0.4));
      this._quat.identity();
      this._scale.set(w, h, d);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.nearBuildings.setMatrixAt(i, this._mat);
      this.nearBuildings.setColorAt(i, color.set(instanceShade[(i + 2) % instanceShade.length]!));
    }
    this.nearBuildings.instanceMatrix.needsUpdate = true;
    this.nearGroup.add(this.nearBuildings);

    // 2. Tanggul + Pagar (O-EMBANK) sepanjang sisi utara kanal agar tidak menghalangi kamera
    const embMat = createCityMaterial({ color: "#53677e", roughness: 0.83 }, lowQuality);
    this.concreteTex = lowQuality ? null : makeCityConcrete();
    if (embMat instanceof THREE.MeshStandardMaterial) {
      embMat.map = embMat.roughnessMap = embMat.bumpMap = this.concreteTex;
      embMat.bumpScale = 0.12;
    }
    const wallGeom = new THREE.BoxGeometry(40, 1.2, 0.6);
    this.embankmentWall = new THREE.Mesh(wallGeom, embMat);
    this.embankmentWall.name = "O-EMBANK-WALL";
    this.embankmentWall.position.set(0, -0.15, -6.2);
    this.nearGroup.add(this.embankmentWall);

    const postGeom = mergeParts([
      box(0.065, 0.6, 0.065, 0, 0, 0),
      box(0.16, 0.06, 0.16, 0, -0.25, 0),
    ]);
    const postMat = createCityMaterial({ color: "#4b6078", roughness: 0.53 }, lowQuality);
    this.fencePosts = new THREE.InstancedMesh(postGeom, postMat, fenceCount);
    this.fencePosts.name = "O-EMBANK-FENCE";
    for (let i = 0; i < fenceCount; i++) {
      const px = -19.5 + (i / (fenceCount - 1)) * 39;
      this._pos.set(px, 0.72, -6.05);
      this._quat.identity();
      this._scale.set(1, 1, 1);
      this._mat.compose(this._pos, this._quat, this._scale);
      this.fencePosts.setMatrixAt(i, this._mat);
    }
    this.fencePosts.instanceMatrix.needsUpdate = true;
    const rails = new THREE.Mesh(
      mergeParts([box(39.3, 0.066, 0.064, 0, 1.02, -6.05), box(39.3, 0.035, 0.04, 0, 0.74, -6.05)]),
      postMat,
    );
    const coping = new THREE.Mesh(box(40, 0.12, 0.76, 0, 0.43, -6.2), embMat);
    this.nearGroup.add(this.fencePosts, rails, coping);

    // 3. Jembatan lengkung (O-BRIDGE) di x = -0.12 -> dilalui kamera sekitar t = 0.49
    this.bridgeGroup.name = "O-BRIDGE";
    this.bridgeGroup.position.set(-0.12, 0, 0);
    const bridgeMat = createCityMaterial(
      { color: "#586c87", roughness: 0.73, vertexColors: true },
      lowQuality,
    );
    const bridge = new THREE.Mesh(buildCityBridge(compact), bridgeMat);
    this.bridgeGroup.add(bridge);

    // 4. Sampah mengambang (O-TRASH): kantong, gelas, botol
    this.bagCapacity = compact ? 5 : 10;
    this.cupCapacity = compact ? 5 : 9;
    this.bottleCapacity = this.totalTrashCount - this.bagCapacity - this.cupCapacity;

    const bagGeom = buildFloatingBag(compact);
    const bagMat = createCityMaterial(
      {
        color: "#E6EAF2",
        roughness: 0.72,
        transparent: true,
        opacity: 0.72,
      },
      lowQuality,
    );

    const cupGeom = buildFloatingCup(compact);
    const cupMat = createCityMaterial(
      { color: "#a1bdd5", roughness: 0.51, vertexColors: true },
      lowQuality,
    );
    tint(cupGeom, "#dbe8f1");

    const lowBottleGeom = buildLowBottleGeometry();
    const lowBottleMat = createCityMaterial(
      {
        color: "#BFE9FF",
        roughness: 0.45,
        transparent: true,
        opacity: 0.78,
      },
      lowQuality,
    );

    this.trashBags = new THREE.InstancedMesh(bagGeom, bagMat, this.bagCapacity);
    this.trashCups = new THREE.InstancedMesh(cupGeom, cupMat, this.cupCapacity);
    this.trashBottles = new THREE.InstancedMesh(lowBottleGeom, lowBottleMat, this.bottleCapacity);
    this.trashBags.name = "O-TRASH-BAGS";
    this.trashCups.name = "O-TRASH-CUPS";
    this.trashBottles.name = "O-TRASH-BOTTLES";

    let bIdx = 0;
    let cIdx = 0;
    let lIdx = 0;
    for (let i = 0; i < this.totalTrashCount; i++) {
      let kind: 0 | 1 | 2;
      let localIndex = 0;
      if (
        bIdx < this.bagCapacity &&
        (i % 3 === 0 || (cIdx >= this.cupCapacity && lIdx >= this.bottleCapacity))
      ) {
        kind = 0;
        localIndex = bIdx++;
      } else if (cIdx < this.cupCapacity && (i % 3 === 1 || lIdx >= this.bottleCapacity)) {
        kind = 1;
        localIndex = cIdx++;
      } else {
        kind = 2;
        localIndex = lIdx++;
      }

      this.trashSpecs.push({
        kind,
        localIndex,
        baseX: rngRange(rng, -8.5, 10.5),
        baseZ: rngRange(rng, -4.4, 2.2),
        yaw: rngRange(rng, 0, Math.PI * 2),
        tiltBias: rngRange(rng, -0.22, 0.22),
        phase: rngRange(rng, 0, Math.PI * 2),
        driftSpeed: rngRange(rng, 0.08, 0.22),
        scale: rngRange(rng, 0.62, 0.96),
      });
    }

    this.trashGroup.add(this.trashBags, this.trashCups, this.trashBottles);
    this.group.add(this.farGroup, this.midGroup, this.nearGroup, this.bridgeGroup, this.trashGroup);
    this.setTrashVisibleFraction(0);
  }

  get visibleTrashCount(): number {
    return this._visibleTrashCount;
  }

  setCompactMode(compact: boolean): void {
    this.compactMode = compact;
    this.farBuildings.count = compact ? Math.min(30, this.maxFarCount) : this.maxFarCount;
    this.totalTrashCount = compact
      ? Math.min(this.compactTrashCap, this.desktopTrashCap)
      : this.desktopTrashCap;
  }

  setTrashVisibleFraction(fraction01: number): void {
    const k = clamp01(fraction01);
    const minVis = this.compactMode ? Math.min(2, this.minTrashVisible) : this.minTrashVisible;
    const next = Math.round(lerp(minVis, this.totalTrashCount, k));
    this._visibleTrashCount = clamp(next, minVis, this.totalTrashCount);
  }

  /**
   * Memperbarui paralaks 3 lapis, pergeseran muara (t 0.72..1), dan posisi apung sampah di permukaan air.
   */
  update(t: number, camX: number, estuaryMix: number, water: WaterSystem, waveTime: number): void {
    const est = clamp01(estuaryMix);
    const farParallaxOffset = camX * 0.85;
    const midParallaxOffset = camX * 0.55;

    // Muara: kota dan tanggul mundur perlahan ke belakang dan turun agar menghilang mulus tanpa meloncat
    const farZ = -est * 18;
    const midZ = -est * 16;
    const nearZ = -est * 14;
    const sinkY = -est * 2.2;

    this.farGroup.position.set(farParallaxOffset, sinkY * 0.6, farZ);
    this.midGroup.position.set(midParallaxOffset, sinkY * 0.85, midZ);
    this.nearGroup.position.set(0, sinkY, nearZ);
    this.bridgeGroup.position.set(-0.12 - est * 6, -est * 1.6, -est * 10);
    this.bridgeGroup.visible = est < 0.98;

    this.setTrashVisibleFraction(clamp01(t / 0.7));

    let bagCount = 0;
    let cupCount = 0;
    let bottleCount = 0;

    for (let i = 0; i < this._visibleTrashCount; i++) {
      const spec = this.trashSpecs[i]!;
      const wx = spec.baseX + t * 2.4 * spec.driftSpeed;
      const wz = spec.baseZ + Math.sin(waveTime * 0.5 + spec.phase) * 0.12 - est * 1.5;
      const sample = water.sampleHeightAndNormal(wx, wz, this._normal);

      this._pos.set(wx, sample.y - 0.04 + Math.sin(waveTime * 1.4 + spec.phase) * 0.02, wz);
      this._tiltQuat.setFromUnitVectors(this._up, sample.normal);
      this._euler.set(spec.tiltBias, spec.yaw + waveTime * 0.12, spec.tiltBias * 0.6);
      this._quat.setFromEuler(this._euler).premultiply(this._tiltQuat);
      const scaleFade = spec.scale * (1 - est * 0.35);
      this._scale.set(scaleFade, scaleFade, scaleFade);
      this._mat.compose(this._pos, this._quat, this._scale);

      if (spec.kind === 0) {
        this.trashBags.setMatrixAt(bagCount++, this._mat);
      } else if (spec.kind === 1) {
        this.trashCups.setMatrixAt(cupCount++, this._mat);
      } else {
        this.trashBottles.setMatrixAt(bottleCount++, this._mat);
      }
    }

    this.trashBags.count = bagCount;
    this.trashCups.count = cupCount;
    this.trashBottles.count = bottleCount;
    this.trashBags.instanceMatrix.needsUpdate = true;
    this.trashCups.instanceMatrix.needsUpdate = true;
    this.trashBottles.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    disposeObject(this.group, { textures: false });
    this.windowAtlasTex?.dispose();
    this.concreteTex?.dispose();
  }
}
