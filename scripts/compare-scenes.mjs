// Menyusun perbandingan sebelum/sesudah tiap scene Home dan satu ikhtisar semua scene.
// Masukan: docs/shots/realisme/before dan docs/shots/realisme/after (hasil scripts/capture-scenes.mjs).
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("../docs/shots/realisme/", import.meta.url));
const scenes = [
  ["b1", "Bab 1 · Lahir"],
  ["b2", "Bab 2 · Sekali Pakai"],
  ["b3", "Bab 3 · Tersesat"],
  ["b4", "Bab 4 · Lautan"],
  ["b5", "Bab 5 · Terurai"],
  ["b6", "Bab 6 · Kembali ke Kita"],
  ["punch", "Punchline"],
  ["b7", "Bab 7 · Di Tempat yang Benar"],
  ["b8", "Bab 8 · Perjalanan Kedua"],
  ["b9", "Bab 9 · Hidup Baru, Tapi..."],
  ["b10", "Bab 10 · Surat Terakhir"],
];
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const label = (w, h, text, size) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><text x="12" y="${h * 0.68}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="700" fill="#1a1a1a">${esc(text)}</text></svg>`,
  );

async function sheet(id, title, w, h, head, labelSize) {
  const gap = 8;
  const width = gap * 3 + w * 2;
  const height = head + h + 36 + gap;
  const [before, after] = await Promise.all(
    ["before", "after"].map((dir) =>
      sharp(resolve(root, dir, `${id}.png`))
        .resize(w, h)
        .toBuffer(),
    ),
  );
  return sharp({ create: { width, height, channels: 3, background: "#f4f4f2" } })
    .composite([
      { input: label(width, head, title, labelSize + 8), left: 0, top: 0 },
      { input: before, left: gap, top: head },
      { input: after, left: gap * 2 + w, top: head },
      { input: label(w, 36, "Sebelum", labelSize), left: gap, top: head + h },
      { input: label(w, 36, "Sesudah", labelSize), left: gap * 2 + w, top: head + h },
    ])
    .png();
}

await mkdir(resolve(root, "compare"), { recursive: true });
for (const [id, title] of scenes) {
  await (await sheet(id, title, 960, 540, 56, 20)).toFile(resolve(root, "compare", `${id}.png`));
  console.log(`compare/${id}.png`);
}

// Ikhtisar: satu baris per scene (sebelum | sesudah) dalam satu gambar
const w = 640;
const h = 360;
const rowH = h + 28;
const head = 60;
const gap = 8;
const layers = [
  {
    input: label(w * 2 + gap * 3, head, "Ikhtisar sebelum dan sesudah · Home Re:bottle", 30),
    left: 0,
    top: 0,
  },
];
for (let i = 0; i < scenes.length; i++) {
  const [id, title] = scenes[i];
  const top = head + i * (rowH + gap);
  for (const [col, dir] of [
    [0, "before"],
    [1, "after"],
  ]) {
    layers.push({
      input: await sharp(resolve(root, dir, `${id}.png`))
        .resize(w, h)
        .toBuffer(),
      left: gap + col * (w + gap),
      top,
    });
  }
  layers.push({
    input: label(w * 2 + gap, 28, `${title}   (kiri: sebelum · kanan: sesudah)`, 15),
    left: gap,
    top: top + h,
  });
}
await sharp({
  create: {
    width: w * 2 + gap * 3,
    height: head + scenes.length * (rowH + gap),
    channels: 3,
    background: "#f4f4f2",
  },
})
  .composite(layers)
  .png()
  .toFile(resolve(root, "compare", "ikhtisar.png"));
console.log("compare/ikhtisar.png");
