/* global document, window */
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1];
const baseUrl = args.find((arg) => !arg.startsWith("--")) ?? "http://localhost:5199/";
const output = fileURLToPath(new URL("../docs/shots/compare/", import.meta.url));
// Opsi: --obj=pier,bins membatasi objek; --v=2,3 membatasi arah. Tanpa opsi, semua ditangkap.
const objects = option("obj")?.split(",") ?? ["hand", "pier", "bins", "coral"];
const variants = option("v")?.split(",").map(Number) ?? [1, 2, 3, 4];
const views = ["hero", "detail"];
const metrics = [];
const browser = await chromium.launch({
  executablePath: process.env.REBOTTLE_CHROMIUM_PATH || undefined,
  args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});

try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });

  for (const obj of objects) {
    const directory = resolve(output, obj);
    await mkdir(directory, { recursive: true });

    for (const v of variants) {
      for (const view of views) {
        const selection = { obj, v, view };
        const url = new URL("/compare.html", baseUrl);
        url.search = new URLSearchParams({ obj, v: String(v), view });
        try {
          const response = await page.goto(url.href, { waitUntil: "domcontentloaded" });
          if (!response?.ok()) throw new Error(`Halaman gagal dimuat (${response?.status()})`);

          await page.waitForFunction(
            () =>
              document.documentElement.dataset.compareReady === "true" && window.__compare?.ready,
            undefined,
            { timeout: 15_000 },
          );
          const stats = await page.evaluate(() => window.__compare);
          if (stats.error === "belum dibuat" && v !== 1) {
            metrics.push({ ...selection, ...stats, status: "belum dibuat" });
            continue;
          }
          if (stats.error) {
            metrics.push({ ...selection, ...stats, status: "error" });
            continue;
          }

          await page.screenshot({
            path: resolve(directory, `${view}-v${v}.png`),
            animations: "disabled",
          });
          metrics.push({ ...selection, ...stats, status: "ok" });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          metrics.push({ ...selection, ready: false, status: "error", error: message });
        }
      }
    }
  }
} finally {
  await browser.close();
}

// Tangkapan sebagian menulis berkas metrik sendiri agar tidak menimpa metrik lengkap.
const metricsFile =
  option("obj") || option("v") ? `metrics-${option("obj") ?? "all"}.json` : "metrics.json";
await writeFile(resolve(output, metricsFile), `${JSON.stringify(metrics, null, 2)}\n`);
const captured = metrics.filter(({ status }) => status === "ok").length;
const pending = metrics.filter(({ status }) => status === "belum dibuat").length;
const errors = metrics.filter(({ status }) => status === "error");
console.log(`${captured} PNG, ${pending} belum dibuat, ${errors.length} galat.`);
for (const { obj, view, v, error } of errors) {
  console.error(`${obj}/${view}-v${v} — ${error}`);
}
if (errors.length > 0) process.exitCode = 1;
