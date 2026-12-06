// Generates the ORIGINAL enchanted book that floats over the 2D Nether portal (our own art, committed to the
// repo; not the Minecraft enchanted book texture): a closed violet book seen slightly from the side, with gold
// corner clasps, a lapis gem in a gold setting, and the page block showing along the right and bottom edges.
//
//   node scripts/make-portal-book.mjs                         writes public/assets/portal/enchanted-book.png
//   node scripts/make-portal-book.mjs --preview <file.png>    also writes an 8x preview
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, encodePng } from './lib/png.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = join(root, 'public/assets/portal/enchanted-book.png');

const W = 16;
const H = 14;

const P = {
  outline: '#1a0b2e',
  coverLight: '#8a5ad8',
  cover: '#6230b0',
  coverDark: '#41197c',
  glint: '#c6a8ff',
  gold: '#f6cb52',
  goldDark: '#a8741a',
  page: '#f1e6c8',
  pageShade: '#c9b48a',
  lapis: '#2f5fd0',
  lapisLight: '#8fb2ff',
  white: '#ffffff',
};

const c = createCanvas(W, H);

// The page block behind the front cover (its right and bottom edges stay visible), outlined.
c.rect(1, 1, W - 1, H - 1, P.outline);
c.rect(2, 2, W - 3, H - 3, P.page);
for (let y = 2; y < H - 1; y++) {
  c.set(W - 2, y, P.pageShade); // the far edge of the pages
  if (y % 2 === 0) c.set(W - 3, y, P.pageShade); // page lines
}
for (let x = 2; x < W - 1; x++) c.set(x, H - 2, P.pageShade);

// Front cover: x 0..12, y 0..10, lit from the upper left, the spine darker on the left.
const CW = 13;
const CH = 11;
c.rect(0, 0, CW, CH, P.outline);
for (let y = 1; y < CH - 1; y++) {
  for (let x = 1; x < CW - 1; x++) {
    let color = P.cover;
    if (x + y <= 5) color = P.coverLight;
    else if (x + y >= 16) color = P.coverDark;
    if (x === 1) color = P.coverDark;
    c.set(x, y, color);
  }
}
// A short glint across the upper left of the cover.
c.set(3, 2, P.glint);
c.set(4, 2, P.glint);
c.set(2, 3, P.glint);

// Gold clasps on the four corners (the outer pixel darker).
const corners = [
  [1, 1, 1, 1],
  [CW - 2, 1, -1, 1],
  [1, CH - 2, 1, -1],
  [CW - 2, CH - 2, -1, -1],
];
for (const [x, y, dx, dy] of corners) {
  c.set(x, y, P.goldDark);
  c.set(x + dx, y, P.gold);
  c.set(x, y + dy, P.gold);
}

// A lapis gem in a gold setting, in the middle of the cover.
const gx = 6;
const gy = 5;
for (const [dx, dy] of [
  [0, -2],
  [-1, -1],
  [1, -1],
  [-2, 0],
  [2, 0],
  [-1, 1],
  [1, 1],
  [0, 2],
]) {
  c.set(gx + dx, gy + dy, dy > 0 || (dy === 0 && dx > 0) ? P.goldDark : P.gold);
}
c.set(gx, gy - 1, P.lapisLight);
c.set(gx - 1, gy, P.lapisLight);
c.set(gx, gy, P.lapis);
c.set(gx + 1, gy, P.lapis);
c.set(gx, gy + 1, P.lapis);
c.set(gx - 1, gy - 1, P.gold);
c.set(gx, gy - 1, P.white); // the gem's glint

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, c.toPng());
console.log(`Wrote ${outFile} (${W}x${H})`);

const previewAt = process.argv.indexOf('--preview');
if (previewAt !== -1 && process.argv[previewAt + 1]) {
  const scale = 8;
  const big = new Uint8Array(W * scale * H * scale * 4);
  for (let y = 0; y < H * scale; y++) {
    for (let x = 0; x < W * scale; x++) {
      const src = (Math.floor(y / scale) * W + Math.floor(x / scale)) * 4;
      big.set(c.data.subarray(src, src + 4), (y * W * scale + x) * 4);
    }
  }
  writeFileSync(process.argv[previewAt + 1], encodePng(W * scale, H * scale, big));
}
