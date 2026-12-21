/* global document, window */
// Menangkap satu bingkai per segmen Home (posisi 0,4 dari tiap bab) ke folder keluaran.
// Pemakaian: node scripts/capture-scenes.mjs <folderKeluaran> [baseUrl] [idScene,idScene]
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const out = resolve(process.argv[2] ?? "docs/shots/realisme/after");
const baseUrl = process.argv[3] ?? "http://localhost:5173/";
const only = process.argv[4]?.split(",");
const browser = await chromium.launch({
  executablePath: process.env.REBOTTLE_CHROMIUM_PATH || undefined,
  args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

async function frame(page, progress, mode) {
  const url = new URL(baseUrl);
  url.hash = "/";
  url.searchParams.set("q", "high");
  url.searchParams.set("freeze", String(progress));
  url.searchParams.set("noaudio", "");
  url.searchParams.set("capture", mode);
  await page.goto(url.toString(), { waitUntil: "domcontentloaded" });
  await page.locator("canvas[data-capture-stage]").waitFor({ state: "visible" });
  await page.waitForFunction(
    (target) => {
      const root = document.documentElement;
      return (
        root.dataset.captureReady === "true" &&
        root.dataset.captureProgress !== undefined &&
        Math.abs(Number(root.dataset.captureProgress) - target) <= 0.00001
      );
    },
    progress,
    { timeout: 30_000 },
  );
  await page.evaluate(() => document.fonts.ready.then(() => {}));
}

try {
  await mkdir(out, { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 1600, height: 900 },
    reducedMotion: "no-preference",
  });
  await frame(page, 0, "poster");
  const segments = await page.evaluate(() => window.__REBOTTLE_CAPTURE_SEGMENTS__);
  const total = segments.reduce((sum, { length }) => sum + length, 0);
  let start = 0;
  for (const { id, length } of segments) {
    if (only && !only.includes(id)) {
      start += length;
      continue;
    }
    await frame(page, (start + 0.4 * length) / total, "shot");
    await page.screenshot({ path: resolve(out, `${id}.png`), animations: "disabled" });
    console.log(id);
    start += length;
  }
} finally {
  await browser.close();
}
