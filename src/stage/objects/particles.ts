import * as THREE from "three";
import {
  createParticleMaterial,
  type ParticleMaterialHandle,
} from "../materials/particle-material";
import { QUALITY_PRESETS, type QualityConfig } from "../quality";
import type { SharedObjectHandle, StageContext } from "../stage";
import { clamp01, lerp, smoothstep } from "../util/math";
import { createRng, rngRange } from "../util/rng";
import { BOTTLE_PROFILE } from "./bottle";

export const MAX_PARTICLES = 2400;
const MAX_SHARDS = 44;
const TWO_PI = Math.PI * 2;

export interface ParticleParams {
  breakAmt: number;
  flow: number;
  settle: number;
  time: number;
  fade: number;
  sizeScale: number;
  attract: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3];
}

interface ShardSeed {
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  spinAxis: THREE.Vector3;
  baseEuler: THREE.Euler;
  scale: THREE.Vector3;
  spread: number;
  spinRate: number;
  phase: number;
}

function sampleProfileRadius(y: number): number {
  for (let i = 0; i < BOTTLE_PROFILE.length - 1; i++) {
    const [r0, y0] = BOTTLE_PROFILE[i]!;
    const [r1, y1] = BOTTLE_PROFILE[i + 1]!;
    if (y >= y0 && y <= y1) {
      const span = y1 - y0;
      const k = span > 0 ? (y - y0) / span : 0;
      return lerp(r0, r1, k);
    }
  }
  return 0.126;
}

/**
 * Menghitung posisi partikel mikroplastik secara deterministik (bukan integrasi Euler),
 * identik dengan vertex shader GLSL sehingga gulir mundur & rewind selalu persis.
 */
export function computeParticlePosition(
  seed: THREE.Vector3,
  rand: THREE.Vector4,
  state: ParticleParams,
  out: THREE.Vector3 = new THREE.Vector3(),
): THREE.Vector3 {
  const outX = seed.x;
  const outY = (seed.y - 1.0) * 0.35;
  const outZ = seed.z;
  const outLen = Math.hypot(outX, outY, outZ);
  const radX = outLen > 0.0001 ? outX / outLen : 0;
  const radY = outLen > 0.0001 ? outY / outLen : 1;
  const radZ = outLen > 0.0001 ? outZ / outLen : 0;

  const t = state.time;
  const curlX =
    Math.sin(seed.y * 3.1 + t * 0.7 + rand.x * TWO_PI) * 0.45 +
    Math.cos(t * 0.4 + rand.y * TWO_PI) * 0.25;
  const curlY =
    Math.cos(seed.x * 3.7 + t * 0.6 + rand.y * TWO_PI) * 0.35 +
    Math.sin(t * 0.5 + rand.z * TWO_PI) * 0.2;
  const curlZ =
    Math.sin(seed.z * 3.3 - t * 0.65 + rand.z * TWO_PI) * 0.45 +
    Math.cos(t * 0.35 + rand.w * TWO_PI) * 0.25;

  const spread = 0.75 + 2.2 * rand.w;
  const driftX = seed.x + (radX * spread + curlX) * state.breakAmt;
  const driftY = seed.y + (radY * spread + curlY) * state.breakAmt;
  const driftZ = seed.z + (radZ * spread + curlZ) * state.breakAmt;

  const fishIdx = Math.floor(rand.w * 3) % 3;
  const targetFish = state.attract[fishIdx] ?? state.attract[0];
  const funScale = (1 - state.flow) * 0.45;
  const funX = Math.cos(rand.x * TWO_PI + state.flow * 5.0) * funScale;
  const funY = Math.sin(rand.y * TWO_PI + state.flow * 4.0) * 0.5 * funScale;
  const funZ = Math.sin(rand.x * TWO_PI + state.flow * 5.0) * funScale;

  const flowMix = smoothstep(0, 1, state.flow);
  const flowX = lerp(driftX, targetFish.x + funX, flowMix);
  const flowY = lerp(driftY, targetFish.y + funY, flowMix);
  const flowZ = lerp(driftZ, targetFish.z + funZ, flowMix);

  const r = Math.sqrt(clamp01(rand.x));
  const ang = rand.y * TWO_PI;
  const filletX = Math.cos(ang) * r * 1.05;
  const filletY = 0.24 + rand.z * 0.08;
  const filletZ = Math.sin(ang) * r * 0.42;

  const settleMix = smoothstep(0, 1, state.settle);
  return out.set(
    lerp(flowX, filletX, settleMix),
    lerp(flowY, filletY, settleMix),
    lerp(flowZ, filletZ, settleMix),
  );
}

function buildParticlesGeometry(): THREE.BufferGeometry {
  const rng = createRng(512);
  const positions = new Float32Array(MAX_PARTICLES * 3);
  const seeds = new Float32Array(MAX_PARTICLES * 3);
  const rands = new Float32Array(MAX_PARTICLES * 4);
  const sizes = new Float32Array(MAX_PARTICLES);

  for (let i = 0; i < MAX_PARTICLES; i++) {
    // Urutan golden-ratio agar pemangkasan drawRange (800/1400/2400) tetap merata di seluruh botol
    const frac = (((i * 0.61803398875) % 1) + 1) % 1;
    const y = lerp(0.05, 1.88, frac);
    const radius = sampleProfileRadius(y) * rngRange(rng, 0.9, 1.0);
    const theta = rngRange(rng, 0, TWO_PI);
    const sx = radius * Math.sin(theta);
    const sz = radius * Math.cos(theta);

    const i3 = i * 3;
    positions[i3] = sx;
    positions[i3 + 1] = y;
    positions[i3 + 2] = sz;
    seeds[i3] = sx;
    seeds[i3 + 1] = y;
    seeds[i3 + 2] = sz;

    const i4 = i * 4;
    rands[i4] = rng();
    rands[i4 + 1] = rng();
    rands[i4 + 2] = rng();
    rands[i4 + 3] = rng();

    sizes[i] = rngRange(rng, 2.0, 6.0);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));
  geom.setAttribute("aRand", new THREE.BufferAttribute(rands, 4));
  geom.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 12);
  return geom;
}

/**
 * Geometri pecahan dinding plastik PET tipis melengkung dengan tepi tajam tidak beraturan
 * (6 segitiga per serpihan -> total <= 264 segitiga untuk 44 serpihan, 1 draw call).
 */
function buildIrregularShardGeometry(): THREE.BufferGeometry {
  // 1 titik pusat sedikit melengkung (meniru dinding botol silinder) + 6 sudut tepi pecah tak beraturan
  const positions = new Float32Array([
    0.0,
    0.0,
    0.014, // pusat cembung tipis
    0.0,
    0.135,
    -0.004,
    0.095,
    0.055,
    -0.012,
    0.072,
    -0.078,
    -0.009,
    -0.018,
    -0.125,
    -0.002,
    -0.092,
    -0.042,
    -0.011,
    -0.068,
    0.074,
    -0.008,
  ]);
  const indices = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 1];
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function buildShardSeeds(): ShardSeed[] {
  const rng = createRng(589);
  const seeds: ShardSeed[] = [];
  for (let i = 0; i < MAX_SHARDS; i++) {
    const frac = (((i * 0.61803398875) % 1) + 1) % 1;
    const y = lerp(0.14, 1.72, frac);
    const r = sampleProfileRadius(y);
    const theta = rngRange(rng, 0, TWO_PI);
    const origin = new THREE.Vector3(r * Math.sin(theta), y, r * Math.cos(theta));
    const dir = new THREE.Vector3(
      Math.sin(theta) + rngRange(rng, -0.25, 0.25),
      (y - 0.95) * 0.38 + rngRange(rng, -0.18, 0.24),
      Math.cos(theta) + rngRange(rng, -0.25, 0.25),
    ).normalize();
    const spinAxis = new THREE.Vector3(
      rngRange(rng, -1, 1),
      rngRange(rng, -1, 1),
      rngRange(rng, -1, 1),
    ).normalize();
    const baseEuler = new THREE.Euler(
      rngRange(rng, -0.45, 0.45),
      theta,
      rngRange(rng, -0.45, 0.45),
    );
    const size = rngRange(rng, 0.45, 1.18);
    const scale = new THREE.Vector3(
      size * rngRange(rng, 0.72, 1.32),
      size * rngRange(rng, 0.75, 1.38),
      size,
    );
    seeds.push({
      origin,
      dir,
      spinAxis,
      baseEuler,
      scale,
      spread: rngRange(rng, 0.55, 2.05),
      spinRate: rngRange(rng, 0.65, 2.1),
      phase: rngRange(rng, 0, TWO_PI),
    });
  }
  return seeds;
}

function shardCountForQuality(config: QualityConfig): number {
  if (config.particles >= 2000) return MAX_SHARDS;
  if (config.particles >= 1200) return 28;
  return 16;
}

/**
 * Sistem partikel mikroplastik (THREE.Points + ShaderMaterial kepingan/serat/butiran)
 * dilengkapi serpihan pecahan plastik PET 3D transparan bertepi tidak beraturan (InstancedMesh)
 * yang aktif saat botol pecah (B5) dan mundur utuh saat rewind (Punchline).
 */
export class Particles implements SharedObjectHandle {
  readonly group = new THREE.Group();
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;
  readonly shardsMesh: THREE.InstancedMesh;

  private readonly matHandle: ParticleMaterialHandle;
  private readonly shardMaterial: THREE.MeshPhysicalMaterial;
  private readonly shardSeeds: ShardSeed[];
  private readonly shardDummy = new THREE.Object3D();
  private readonly shardBaseQuat = new THREE.Quaternion();
  private readonly shardSpinQuat = new THREE.Quaternion();
  private _activeCount: number;
  private _activeShards: number;
  private readonly state: ParticleParams;

  constructor(parent: THREE.Object3D, quality: QualityConfig = QUALITY_PRESETS.high) {
    this.group.name = "O-PARTICLES";
    parent.add(this.group);

    this.matHandle = createParticleMaterial();
    this.material = this.matHandle.material;
    this.state = {
      breakAmt: 0,
      flow: 0,
      settle: 0,
      time: 0,
      fade: 1,
      sizeScale: 1,
      attract: this.matHandle.attract,
    };

    const geom = buildParticlesGeometry();
    this._activeCount = Math.min(MAX_PARTICLES, quality.particles);
    geom.setDrawRange(0, this._activeCount);

    this.points = new THREE.Points(geom, this.material);
    this.points.name = "MicroplasticPoints";
    this.points.frustumCulled = false;

    // Serpihan plastik PET 3D bening bertepi tidak beraturan — hanya tampil saat pecahan terbuka
    this.shardSeeds = buildShardSeeds();
    this._activeShards = shardCountForQuality(quality);
    this.shardMaterial = new THREE.MeshPhysicalMaterial({
      color: "#D6EAFA",
      roughness: 0.08,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      reflectivity: 0.92,
      envMapIntensity: 1.85,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      forceSinglePass: true,
      side: THREE.DoubleSide,
    });
    this.shardsMesh = new THREE.InstancedMesh(
      buildIrregularShardGeometry(),
      this.shardMaterial,
      MAX_SHARDS,
    );
    this.shardsMesh.name = "PlasticShards";
    this.shardsMesh.count = this._activeShards;
    this.shardsMesh.frustumCulled = false;
    this.shardsMesh.visible = false;

    // Variasi warna tipis antar pecahan PET (bening es, kebiruan dingin, keperakan)
    const tint = new THREE.Color();
    const tintRng = createRng(607);
    for (let i = 0; i < MAX_SHARDS; i++) {
      const cool = 0.84 + tintRng() * 0.16;
      this.shardsMesh.setColorAt(i, tint.setRGB(cool * 0.9, cool * 0.97, 1.0));
    }
    if (this.shardsMesh.instanceColor) this.shardsMesh.instanceColor.needsUpdate = true;

    this.group.add(this.points, this.shardsMesh);
    this.group.visible = false;
  }

  get activeCount(): number {
    return this._activeCount;
  }

  getState(): Readonly<ParticleParams> {
    return this.state;
  }

  private updateShards(): void {
    const { breakAmt, flow, settle, time, fade } = this.state;
    // Sembunyikan serpihan makro saat botol belum pecah (b5_crack <= 60k tris) atau sudah larut ke ikan/piring
    const flowDissolve = 1 - smoothstep(0.04, 0.35, flow);
    const settleDissolve = 1 - smoothstep(0.0, 0.25, settle);
    const shardVis = smoothstep(0.015, 0.14, breakAmt) * flowDissolve * settleDissolve * fade;

    if (shardVis <= 0.005) {
      this.shardsMesh.visible = false;
      return;
    }

    this.shardsMesh.visible = true;
    this.shardMaterial.opacity = 0.58 * shardVis;
    const dummy = this.shardDummy;
    const baseQ = this.shardBaseQuat;
    const spinQ = this.shardSpinQuat;
    const scaleEnvelope = (0.35 + 0.65 * smoothstep(0.0, 0.28, breakAmt)) * flowDissolve;

    for (let i = 0; i < this._activeShards; i++) {
      const s = this.shardSeeds[i]!;
      const drift = breakAmt * s.spread;
      const swayX = Math.sin(time * 0.65 + s.phase) * 0.16 * breakAmt;
      const swayY = Math.cos(time * 0.55 + s.phase * 1.3) * 0.12 * breakAmt;
      const swayZ = Math.sin(time * 0.5 - s.phase * 0.9) * 0.16 * breakAmt;

      dummy.position.set(
        s.origin.x + s.dir.x * drift + swayX,
        s.origin.y + s.dir.y * drift + swayY,
        s.origin.z + s.dir.z * drift + swayZ,
      );

      baseQ.setFromEuler(s.baseEuler);
      spinQ.setFromAxisAngle(s.spinAxis, breakAmt * s.spinRate * 2.4 + time * 0.45 * s.spinRate);
      dummy.quaternion.copy(spinQ).multiply(baseQ);
      dummy.scale.copy(s.scale).multiplyScalar(scaleEnvelope);
      dummy.updateMatrix();
      this.shardsMesh.setMatrixAt(i, dummy.matrix);
    }
    this.shardsMesh.instanceMatrix.needsUpdate = true;
  }

  setParams(
    patch: Partial<
      Omit<ParticleParams, "attract"> & {
        color?: THREE.ColorRepresentation;
        attract?: readonly THREE.Vector3[];
      }
    >,
  ): void {
    const u = this.material.uniforms;
    if (patch.breakAmt !== undefined) {
      this.state.breakAmt = clamp01(patch.breakAmt);
      u.uBreak!.value = this.state.breakAmt;
    }
    if (patch.flow !== undefined) {
      this.state.flow = clamp01(patch.flow);
      u.uFlow!.value = this.state.flow;
    }
    if (patch.settle !== undefined) {
      this.state.settle = clamp01(patch.settle);
      u.uSettle!.value = this.state.settle;
    }
    if (patch.time !== undefined) {
      this.state.time = patch.time;
      u.uTime!.value = patch.time;
    }
    if (patch.fade !== undefined) {
      this.state.fade = clamp01(patch.fade);
      u.uFade!.value = this.state.fade;
    }
    if (patch.sizeScale !== undefined) {
      this.state.sizeScale = Math.max(0.5, patch.sizeScale);
      u.uSizeScale!.value = this.state.sizeScale;
    }
    if (patch.color !== undefined) {
      (u.uColor!.value as THREE.Color).set(patch.color);
    }
    if (patch.attract !== undefined) {
      for (let i = 0; i < 3; i++) {
        const src = patch.attract[i];
        if (src) this.matHandle.attract[i]!.copy(src);
      }
    }
    this.updateShards();
  }

  setAttractTarget(index: 0 | 1 | 2, pos: THREE.Vector3): void {
    this.matHandle.attract[index].copy(pos);
  }

  setQuality(config: QualityConfig): void {
    this._activeCount = Math.min(MAX_PARTICLES, config.particles);
    this.points.geometry.setDrawRange(0, this._activeCount);
    this._activeShards = shardCountForQuality(config);
    this.shardsMesh.count = this._activeShards;
    this.updateShards();
  }

  reset(): void {
    this.group.visible = false;
    this.group.position.set(0, 0, 0);
    this.group.rotation.set(0, 0, 0);
    this.group.scale.set(1, 1, 1);
    this.setParams({
      breakAmt: 0,
      flow: 0,
      settle: 0,
      time: 0,
      fade: 1,
      sizeScale: 1,
      color: "#E6EAF2",
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    this.points.geometry.dispose();
    this.shardsMesh.geometry.dispose();
    this.shardMaterial.dispose();
    this.matHandle.dispose();
  }
}

/**
 * Mengambil atau membuat & mendaftarkan sistem Particles bersama pada key `'particles'`.
 */
export function ensureParticles(ctx: StageContext): Particles {
  const existing = ctx.shared.get<Particles>("particles");
  if (existing) return existing;
  const particles = new Particles(ctx.scene, ctx.qualityConfig);
  return ctx.shared.register("particles", particles);
}
