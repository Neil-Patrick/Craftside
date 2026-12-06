// Generates the ORIGINAL moon for the 2D sky (our own art, committed to the repo): a pale full moon with
// a few craters, a lit rim on the upper left, and a sparse dithered halo, to sit beside bg-sun.png.
//
//   node scripts/make-moon.mjs                         writes public/assets/background/bg-moon.png
//   node scripts/make-moon.mjs --preview <file.png>    also writes an 8x preview
//
// The random source is seeded, so the same script always draws the same moon. Change SEED to redraw.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, encodePng } from './lib/png.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = join(root, 'public/assets/background/bg-moon.png');

const SIZE = 34;
const C = (SIZE - 1) / 2; // center
const R = 10.5; // disc radius
const HALO = 15; // outer halo radius
const SEED = 23;

// Cool, pale greys that read as moonlight against the night gradient.
const P = {
  rim: '#ffffff',
  light: '#eef1fb',
  base: '#d6dcef',
  shade: '#b4bcd9',
  edge: '#959fc4',
  crater: '#bcc3de',
  craterDark: '#9aa3c6',
  halo: [200, 210, 245],
};

/** Small seeded random source (mulberry32). */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = random(SEED);

const c = createCanvas(SIZE, SIZE);
const dist = (x, y) => Math.hypot(x - C, y - C);

// Halo: two sparse dithered rings, see-through (alpha written directly).
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const d = dist(x, y);
    if (d <= R || d > HALO) continue;
    const inner = d < R + 2.2;
    const on = inner ? (x + y) % 2 === 0 : x % 2 === 0 && y % 2 === 0 && (x + y) % 4 === 0;
    if (!on) continue;
    const i = (y * SIZE + x) * 4;
    c.data.set([...P.halo, inner ? 120 : 70], i);
  }
}

// Disc: lit from the upper left, darker toward the lower right edge.
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const d = dist(x, y);
    if (d > R) continue;
    const light = (C - x + (C - y)) / (2 * R); // -1 (lower right) .. 1 (upper left)
    let color = P.base;
    if (d > R - 1) color = light > 0.15 ? P.rim : P.edge;
    else if (light > 0.35) color = P.light;
    else if (light < -0.35) color = P.shade;
    c.set(x, y, color);
  }
}

// Craters: small rings with a dark lower-right rim, kept inside the disc.
const craters = [
  [-3, -2, 2.4],
  [3, 3, 1.8],
  [-1, 5, 1.2],
  [4, -4, 1.3],
];
for (let i = 0; i < 3; i++) craters.push([Math.round((rnd() - 0.5) * 12), Math.round((rnd() - 0.5) * 12), 0.8]);
for (const [dx, dy, r] of craters) {
  const cx = C + dx;
  const cy = C + dy;
  for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) {
    for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      if (dist(x, y) > R - 1.5) continue;
      const d = Math.hypot(x - cx, y - cy);
      if (d > r + 0.5) continue;
      c.set(x, y, d > r - 0.6 && x + y > cx + cy ? P.craterDark : P.crater);
    }
  }
}

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, c.toPng());
console.log(`Wrote ${outFile} (${SIZE}x${SIZE})`);

const previewAt = process.argv.indexOf('--preview');
if (previewAt !== -1 && process.argv[previewAt + 1]) {
  const scale = 8;
  const big = new Uint8Array(SIZE * scale * SIZE * scale * 4);
  for (let y = 0; y < SIZE * scale; y++) {
    for (let x = 0; x < SIZE * scale; x++) {
      const src = (Math.floor(y / scale) * SIZE + Math.floor(x / scale)) * 4;
      big.set(c.data.subarray(src, src + 4), (y * SIZE * scale + x) * 4);
    }
  }
  writeFileSync(process.argv[previewAt + 1], encodePng(SIZE * scale, SIZE * scale, big));
}
