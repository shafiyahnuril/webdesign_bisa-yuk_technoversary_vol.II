import * as THREE from "three";
import { makeReefRockPbrSet } from "../textures/coral-textures";
import type { SharedObjectHandle, StageContext } from "../stage";

export interface FlashRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FlashPass extends SharedObjectHandle {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  setRect(rect: FlashRect | null): void;
  setScissorRect(rect: FlashRect | null): void;
  setActive(active: boolean): void;
  isActive(): boolean;
  setOpacity(alpha: number): void;
  getOpacity(): number;
  renderPass(timeSeconds?: number): void;
  reset(): void;
  dispose(): void;
}

const BACKDROP_VERT = /* glsl */ `
  varying vec2 vScreenUv;
  void main() {
    vScreenUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const BACKDROP_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vScreenUv;

  void main() {
    // Gradien langit sejuk lembut dari cakrawala berkabut (#4F959A) ke atas (#1B4D5B)
    vec3 horizon = vec3(0.32, 0.62, 0.63);
    vec3 col = mix(horizon, uColor, smoothstep(0.15, 0.95, vScreenUv.y));
    gl_FragColor = vec4(col, uOpacity);
  }
`;

const CLEAN_WATER_VERT = /* glsl */ `
  uniform float uTime;
  varying float vWave;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec3 p = position;
    float w1 = sin(p.x * 1.15 + uTime * 1.1) * 0.022;
    float w2 = cos(p.z * 1.9 - uTime * 0.85 + p.x * 0.45) * 0.014;
    float w3 = sin((p.x - p.z) * 2.8 + uTime * 1.55) * 0.007;
    p.y += w1 + w2 + w3;
    vWave = w1 + w2 + w3;

    float dpdx = cos(p.x * 1.15 + uTime * 1.1) * 0.025
               - sin(p.z * 1.9 - uTime * 0.85 + p.x * 0.45) * 0.0063
               + cos((p.x - p.z) * 2.8 + uTime * 1.55) * 0.0196;
    float dpdz = -sin(p.z * 1.9 - uTime * 0.85 + p.x * 0.45) * 0.0266
               - cos((p.x - p.z) * 2.8 + uTime * 1.55) * 0.0196;
    vec3 nLocal = normalize(vec3(-dpdx, 1.0, -dpdz));

    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * nLocal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CLEAN_WATER_FRAG = /* glsl */ `
  precision mediump float;
  uniform float uTime;
  uniform float uOpacity;
  varying float vWave;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    // Mikro-riak jernih mengalir searah arus sungai (+X)
    float r1 = vNoise(vWorldPos.xz * 2.4 - vec2(uTime * 0.75, 0.0));
    float r2 = vNoise(vWorldPos.xz * 5.8 - vec2(uTime * 1.15, -uTime * 0.25));
    vec3 N = normalize(vWorldNormal + vec3((r1 - 0.5) * 0.16, 0.0, (r2 - 0.5) * 0.16));

    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float f = 1.0 - NdotV;
    float fresnel = 0.03 + 0.97 * (f * f * f * f * f);

    vec3 deep = vec3(0.095, 0.34, 0.40);      // #185766
    vec3 shallow = vec3(0.22, 0.66, 0.64);    // #38A8A3
    vec3 skyRefl = vec3(0.62, 0.90, 0.84);    // #9FE6D0 lembut

    float bankProx = smoothstep(0.18, 0.96, abs(vUv.y - 0.5) * 2.0);
    vec3 waterCol = mix(deep, shallow, bankProx * 0.68 + clamp(vWave * 8.0 + 0.45, 0.0, 1.0) * 0.26);

    // Kaustik halus di dasar sungai jernih
    float c1 = vNoise(vWorldPos.xz * 1.8 - vec2(uTime * 0.4, uTime * 0.15));
    float c2 = vNoise(vWorldPos.xz * 2.6 - vec2(uTime * 0.55, -uTime * 0.2));
    float caustic = pow(1.0 - abs(c1 - c2), 4.0);
    waterCol += vec3(0.28, 0.76, 0.72) * caustic * 0.18;

    // Pantulan langit Fresnel & kilau matahari lembut
    vec3 col = mix(waterCol, skyRefl, fresnel * 0.62);
    vec3 sunDir = normalize(vec3(-0.35, 0.55, -0.75));
    vec3 H = normalize(sunDir + V);
    float spec = pow(max(dot(N, H), 0.0), 120.0) * 0.75;
    col += vec3(0.92, 0.99, 0.97) * spec;

    // Buih tipis di tepi tanggul
    float shoreFoam = smoothstep(0.84, 0.98, bankProx) * smoothstep(0.42, 0.72, r2);
    col = mix(col, vec3(0.94, 0.98, 0.97), shoreFoam * 0.35);

    gl_FragColor = vec4(col, uOpacity);
  }
`;

/** Membuat geometri tanggul berbatu landai alami di sisi sungai jernih B7c. */
function buildOrganicRiverBankGeometry(): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(40, 0.85, 2.6, 24, 2, 3);
  const pos = geom.getAttribute("position")!;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const undulate = Math.sin(x * 0.65) * 0.12 + Math.cos(x * 1.4 + z) * 0.06;
    const slope = y > 0 ? undulate : 0;
    pos.setXYZ(i, x, y + slope, z + Math.sin(x * 0.8) * 0.14);
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Jendela kilas Bab 7c:
 * Menggunakan renderer Stage yang sama via viewport + scissor tanpa membuat WebGLRenderer kedua.
 */
export function createFlashPass(ctx: StageContext): FlashPass {
  const flashGroup = new THREE.Group();
  flashGroup.name = "O-FLASH-PASS";

  const flashScene = new THREE.Scene();
  flashScene.background = null;
  flashScene.fog = null;

  const flashCamera = new THREE.PerspectiveCamera(34, 34 / 26, 0.1, 80);
  flashCamera.position.set(0, 2.2, 8.5);
  flashCamera.lookAt(0, 0.1, 0);

  const keyLight = new THREE.DirectionalLight(0xeefcf8, 2.1);
  keyLight.position.set(-3, 6, 4);
  const fillLight = new THREE.HemisphereLight(0x9fe6d0, 0x173e47, 0.65);
  flashScene.add(keyLight, fillLight);

  // Langit latar transparan dirender terakhir pada depth=0.9999 sehingga hanya mengisi piksel kosong tanpa double-alpha
  const backdropUniforms = {
    uColor: { value: new THREE.Color("#1F4F5E") },
    uOpacity: { value: 1 },
  };
  const backdropGeom = new THREE.PlaneGeometry(2, 2);
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: backdropUniforms,
    vertexShader: BACKDROP_VERT,
    fragmentShader: BACKDROP_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const backdropMesh = new THREE.Mesh(backdropGeom, backdropMat);
  backdropMesh.frustumCulled = false;
  backdropMesh.renderOrder = 10;
  flashScene.add(backdropMesh);

  // Sungai versi jernih (tanpa kota, tanpa kabut, tanpa sampah) dengan Fresnel, kaustik, & mikro-riak
  const waterUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 1 },
  };
  const waterGeom = new THREE.PlaneGeometry(40, 14, 48, 24);
  waterGeom.rotateX(-Math.PI * 0.5);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: CLEAN_WATER_VERT,
    fragmentShader: CLEAN_WATER_FRAG,
    transparent: false,
    depthWrite: true,
  });
  const waterMesh = new THREE.Mesh(waterGeom, waterMat);
  waterMesh.renderOrder = 0;
  flashScene.add(waterMesh);

  // Tepian sungai batu & lumut sejuk alami tanpa tumpang-tindih dengan tepi air z = ±7
  const bankMaps = makeReefRockPbrSet(128);
  const bankGeom = buildOrganicRiverBankGeometry();
  const bankMat = new THREE.MeshStandardMaterial({
    color: "#2C5E5E",
    map: bankMaps.map,
    normalMap: bankMaps.normalMap,
    roughnessMap: bankMaps.roughnessMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.92,
    metalness: 0,
  });
  bankMat.depthWrite = true;
  const farBank = new THREE.Mesh(bankGeom, bankMat);
  farBank.position.set(0, 0.2, -8.35);
  farBank.renderOrder = 0;
  const nearBank = new THREE.Mesh(bankGeom, bankMat);
  nearBank.position.set(0, 0.12, 8.35);
  nearBank.renderOrder = 0;
  flashScene.add(farBank, nearBank);

  let cachedRect: FlashRect | null = null;
  let active = false;
  let opacity = 1;
  let disposed = false;

  const setOpacity = (alpha: number) => {
    const next = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
    opacity = next;
    const isTransparent = next < 0.999;

    backdropUniforms.uOpacity.value = next;
    backdropMat.transparent = isTransparent;

    waterUniforms.uOpacity.value = next;
    waterMat.transparent = isTransparent;
    waterMat.depthWrite = true;

    bankMat.opacity = next;
    bankMat.transparent = isTransparent;
    bankMat.depthWrite = true;
  };

  const setRect = (rect: FlashRect | null) => {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      cachedRect = null;
      return;
    }
    cachedRect = {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
    flashCamera.aspect = cachedRect.width / cachedRect.height;
    flashCamera.updateProjectionMatrix();
  };

  return {
    group: flashGroup,
    scene: flashScene,
    camera: flashCamera,
    setRect,
    setScissorRect: setRect,
    setActive(nextActive: boolean) {
      active = nextActive;
    },
    isActive() {
      return active;
    },
    setOpacity,
    getOpacity() {
      return opacity;
    },
    renderPass(timeSeconds = ctx.uniforms.uTime.value) {
      if (disposed || !active || !cachedRect || opacity <= 0.005) return;
      const { renderer, size } = ctx;
      if (size.w <= 0 || size.h <= 0) return;

      waterUniforms.uTime.value = ctx.reducedMotion ? 0 : timeSeconds;

      const rx = Math.max(0, Math.min(size.w - 1, cachedRect.x));
      const rw = Math.max(1, Math.min(size.w - rx, cachedRect.width));
      const rh = Math.max(1, Math.min(size.h, cachedRect.height));
      const ry = Math.max(0, Math.min(size.h - rh, size.h - (cachedRect.y + rh)));

      const prevAutoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.setViewport(rx, ry, rw, rh);
        renderer.setScissor(rx, ry, rw, rh);
        renderer.setScissorTest(true);
        renderer.clearDepth();
        renderer.render(flashScene, flashCamera);
      } finally {
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, size.w, size.h);
        renderer.setScissor(0, 0, size.w, size.h);
        renderer.autoClear = prevAutoClear;
      }
    },
    reset() {
      active = false;
      setOpacity(1);
      waterUniforms.uTime.value = 0;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      active = false;
      backdropGeom.dispose();
      backdropMat.dispose();
      waterGeom.dispose();
      waterMat.dispose();
      bankGeom.dispose();
      bankMat.dispose();
      bankMaps.dispose();
      flashScene.clear();
      flashGroup.removeFromParent();
    },
  };
}

export const factoryFlash = createFlashPass;
