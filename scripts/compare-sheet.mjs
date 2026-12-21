/* Menyusun lembar perbandingan 4 arah × 2 tampilan per objek dari hasil compare-capture. */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("../docs/shots/compare/", import.meta.url));
const objects = {
  hand: "Tangan memegang botol",
  pier: "Dermaga",
  bins: "Tempat sampah",
  coral: "Terumbu karang",
};
const titles = [
  "1 · Clay + Three.js (sekarang)",
  "2 · Clay + Sculta",
  "3 · Realisme + Three.js",
  "4 · Realisme + Sculta",
];
const views = ["hero", "detail"];
const W = 640;
const H = 360;
const HEAD = 64;
const LABEL = 54;
const GAP = 8;

const readJson = async (name) => JSON.parse(await readFile(resolve(root, name), "utf8"));
const base = await readJson("metrics.json");

const esc = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const text = (x, y, size, weight, fill, value) =>
  `<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(value)}</text>`;
const svg = (width, height, body) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`,
  );

for (const [obj, name] of Object.entries(objects)) {
  const own = await readJson(`metrics-${obj}.json`);
  const stat = (v, view) =>
    [...own, ...base.filter((row) => row.v === 1)].find(
      (row) => row.obj === obj && row.v === v && row.view === view,
    );

  const width = GAP + 4 * (W + GAP);
  const height = HEAD + 2 * (H + LABEL + GAP);
  const layers = [
    {
      input: svg(width, HEAD, text(GAP * 2, 42, 30, 700, "#1a1a1a", `Perbandingan: ${name}`)),
      left: 0,
      top: 0,
    },
  ];

  for (let row = 0; row < views.length; row++) {
    for (let v = 1; v <= 4; v++) {
      const left = GAP + (v - 1) * (W + GAP);
      const top = HEAD + row * (H + LABEL + GAP);
      const png = await sharp(resolve(root, obj, `${views[row]}-v${v}.png`))
        .resize(W, H)
        .toBuffer();
      const s = stat(v, views[row]);
      const kb = s?.glbBytes ? `${(s.glbBytes / 1024).toFixed(1)} KB GLB` : "tanpa GLB";
      layers.push({ input: png, left, top });
      layers.push({
        input: svg(
          W,
          LABEL,
          text(8, 22, 18, 700, "#1a1a1a", `${titles[v - 1]} · ${row === 0 ? "utama" : "detail"}`) +
            text(
              8,
              44,
              15,
              400,
              "#444",
              `${s?.triangles?.toLocaleString("en-US") ?? "?"} segitiga · ${s?.drawCalls ?? "?"} draw call · ${kb}`,
            ),
        ),
        left,
        top: top + H,
      });
    }
  }

  await sharp({ create: { width, height, channels: 3, background: "#f4f4f2" } })
    .composite(layers)
    .png()
    .toFile(resolve(root, `sheet-${obj}.png`));
  console.log(`sheet-${obj}.png`);
}
