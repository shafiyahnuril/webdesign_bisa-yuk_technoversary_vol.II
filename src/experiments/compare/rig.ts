import * as THREE from "three";
import { QUALITY_PRESETS } from "../../stage/quality";

export const compareQuality = QUALITY_PRESETS.high;

function makeBackground(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kanvas latar tidak tersedia");

  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "#d9d9d9");
  gradient.addColorStop(1, "#b5b5b5");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createCompareRig(canvas: HTMLCanvasElement) {
  const background = makeBackground();
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: compareQuality.antialias,
    powerPreference: "high-performance",
    stencil: false,
    depth: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  // Latar masuk ke pass transmisi agar tetap terlihat melalui plastik bening.
  scene.background = background;

  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-4, 6, 5);
  const fill = new THREE.DirectionalLight(0xffffff, 0.75);
  fill.position.set(4, 2, 4);
  const rim = new THREE.DirectionalLight(0xffffff, 1.8);
  rim.position.set(4.5, 3.5, -4);
  const hemisphere = new THREE.HemisphereLight(0xffffff, 0x999999, 0.9);
  scene.add(key, fill, rim, hemisphere);

  return {
    scene,
    renderer,
    dispose() {
      background.dispose();
      renderer.dispose();
    },
  };
}
