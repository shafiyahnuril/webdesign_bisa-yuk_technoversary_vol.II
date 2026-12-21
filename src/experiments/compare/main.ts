import { createCompareCamera, type CompareView } from "./cameras";
import { getGlbBytes } from "./glb";
import { registry, type CompareObject, type CompareVariant } from "./registry";
import { compareQuality, createCompareRig } from "./rig";

interface CompareMetrics {
  ready: boolean;
  error?: string;
  triangles: number;
  drawCalls: number;
  geometries: number;
  textures: number;
  glbBytes?: number;
}

declare global {
  interface Window {
    __compare: CompareMetrics;
  }
}

const emptyMetrics = {
  triangles: 0,
  drawCalls: 0,
  geometries: 0,
  textures: 0,
};
window.__compare = { ...emptyMetrics, ready: false };

function readSelection(): { object: CompareObject; variant: CompareVariant; view: CompareView } {
  const params = new URLSearchParams(location.search);
  const object = params.get("obj") ?? "hand";
  const variant = params.get("v") ?? "1";
  const view = params.get("view") ?? "hero";

  if (!Object.prototype.hasOwnProperty.call(registry, object)) {
    throw new Error(`Objek tidak dikenal: ${object}`);
  }
  if (variant !== "1" && variant !== "2" && variant !== "3" && variant !== "4") {
    throw new Error(`Varian tidak dikenal: ${variant}`);
  }
  if (view !== "hero" && view !== "detail") {
    throw new Error(`Tampilan tidak dikenal: ${view}`);
  }
  return { object: object as CompareObject, variant, view };
}

function ready(metrics: Omit<CompareMetrics, "ready">) {
  window.__compare = { ...metrics, ready: true };
  document.documentElement.dataset.compareReady = "true";
}

function drawError(canvas: HTMLCanvasElement, message: string) {
  const fallback = document.createElement("canvas");
  fallback.setAttribute("role", "img");
  fallback.setAttribute("aria-label", message);
  canvas.replaceWith(fallback);

  const draw = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, compareQuality.dprCap);
    fallback.width = Math.max(1, fallback.clientWidth * dpr);
    fallback.height = Math.max(1, fallback.clientHeight * dpr);
    const ctx = fallback.getContext("2d");
    if (!ctx) {
      fallback.replaceWith(document.createTextNode(message));
      return;
    }

    ctx.font = `600 ${24 * dpr}px system-ui, sans-serif`;
    ctx.fillStyle = "#262626";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(message, fallback.width / 2, fallback.height / 2, fallback.width * 0.9);
  };

  draw();
  window.addEventListener("resize", draw);
  ready({ ...emptyMetrics, error: message });
}

async function showComparison(
  canvas: HTMLCanvasElement,
  object: CompareObject,
  variant: CompareVariant,
  view: CompareView,
) {
  canvas.setAttribute("aria-label", `Aset ${object}, varian ${variant}, tampilan ${view}`);
  const asset = await registry[object][variant]();
  let rig: ReturnType<typeof createCompareRig> | undefined;

  try {
    rig = createCompareRig(canvas);
    const { scene, renderer } = rig;
    const camera = createCompareCamera(object, view);
    const glbBytes = getGlbBytes(asset.root);
    scene.add(asset.root);

    const draw = () => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compareQuality.dprCap));
      renderer.setSize(width, height, false);

      renderer.render(scene, camera);
      const { render, memory } = renderer.info;
      ready({
        triangles: render.triangles,
        drawCalls: render.calls,
        geometries: memory.geometries,
        textures: memory.textures,
        ...(glbBytes === undefined ? {} : { glbBytes }),
      });
    };

    draw();
    window.addEventListener("resize", draw);
    window.addEventListener("pagehide", (event) => {
      if (event.persisted) return;
      window.removeEventListener("resize", draw);
      asset.dispose();
      rig?.dispose();
    });
  } catch (error) {
    asset.dispose();
    rig?.dispose();
    throw error;
  }
}

const canvas = document.querySelector("canvas");
if (canvas) {
  void (async () => {
    try {
      const { object, variant, view } = readSelection();
      await showComparison(canvas, object, variant, view);
    } catch (error) {
      drawError(canvas, error instanceof Error ? error.message : String(error));
    }
  })();
}
