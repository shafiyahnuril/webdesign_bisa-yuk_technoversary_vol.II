// Partikel debu halus melayang untuk lingkungan panggung (B7 dan B10) tanpa tekstur gambar.
// Debu dianimasikan di vertex shader; waktu diisi pemanggil agar deterministik dan hemat CPU.
import * as THREE from "three";
import { createRng } from "../util/rng";

export interface DustBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface DustMotesOptions {
  readonly count: number;
  readonly bounds: DustBounds;
  readonly color: string;
  readonly opacity: number;
  readonly sizeMin?: number;
  readonly sizeMax?: number;
  readonly seed?: number;
}

const DUST_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uScale;

attribute float aSeed;
attribute float aSize;

varying float vTwinkle;

void main() {
  float t = uTime + aSeed * 6.2831853;
  vec3 p = position;
  // Drift lambat hampir tanpa bobot; tiap partikel punya fase berbeda.
  p.x += sin(t * 0.17 + aSeed * 19.0) * 0.34 + sin(t * 0.08 + aSeed * 5.0) * 0.18;
  p.y += sin(t * 0.12 + aSeed * 27.0) * 0.22;
  p.z += cos(t * 0.14 + aSeed * 13.0) * 0.26;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // Ukuran dalam satuan dunia dikonversi ke piksel memakai skala viewport dari pemanggil.
  float px = aSize * uScale / max(0.7, -mvPosition.z);
  gl_PointSize = clamp(px, 1.0, 10.0);
  vTwinkle = 0.62 + 0.38 * sin(t * 0.9 + aSeed * 31.0);
}
`;

const DUST_FRAGMENT = /* glsl */ `
precision mediump float;

uniform vec3 uColor;
uniform float uOpacity;

varying float vTwinkle;

void main() {
  vec2 centered = gl_PointCoord - vec2(0.5);
  float dist = length(centered);
  float halo = smoothstep(0.5, 0.06, dist);
  float core = smoothstep(0.28, 0.0, dist);
  float alpha = (halo * 0.55 + core * 0.45) * uOpacity * vTwinkle;
  if (alpha <= 0.003) discard;
  gl_FragColor = vec4(uColor, alpha);
}
`;

export class DustMotes {
  readonly points: THREE.Points;

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly timeUniform: { value: number };
  private readonly colorUniform: { value: THREE.Color };
  private readonly opacityUniform: { value: number };
  private readonly scaleUniform: { value: number };

  constructor(options: DustMotesOptions) {
    const { count, bounds, color, opacity, seed = 7101 } = options;
    const sizeMin = options.sizeMin ?? 0.018;
    const sizeMax = options.sizeMax ?? 0.055;
    const rng = createRng(seed);

    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    const sizeSpan = sizeMax - sizeMin;
    for (let i = 0; i < count; i++) {
      positions[i * 3] = bounds.minX + (bounds.maxX - bounds.minX) * rng();
      // Sebaran lebih rapat di udara rendah, sesekali naik tinggi.
      const yBias = Math.pow(rng(), 1.35);
      positions[i * 3 + 1] = bounds.minY + (bounds.maxY - bounds.minY) * yBias;
      positions[i * 3 + 2] = bounds.minZ + (bounds.maxZ - bounds.minZ) * rng();
      seeds[i] = rng();
      sizes[i] = sizeMin + sizeSpan * Math.pow(rng(), 1.7);
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    this.geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

    this.timeUniform = { value: 0 };
    this.colorUniform = { value: new THREE.Color(color) };
    this.opacityUniform = { value: opacity };
    this.scaleUniform = { value: 900 };

    this.material = new THREE.ShaderMaterial({
      vertexShader: DUST_VERTEX,
      fragmentShader: DUST_FRAGMENT,
      uniforms: {
        uTime: this.timeUniform,
        uColor: this.colorUniform,
        uOpacity: this.opacityUniform,
        uScale: this.scaleUniform,
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = "DustMotes";
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  setOpacity(opacity: number): void {
    this.opacityUniform.value = opacity;
  }

  setColor(color: string | THREE.Color): void {
    this.colorUniform.value.set(color);
  }

  /**
   * @param time detik berjalan (tidak maju saat prefers-reduced-motion)
   * @param viewportScale (tinggi kanvas dalam piksel) / (2 * tan(fov/2))
   */
  update(time: number, viewportScale: number): void {
    this.timeUniform.value = time;
    this.scaleUniform.value = viewportScale;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
