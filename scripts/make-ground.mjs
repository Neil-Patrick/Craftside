// Generates the ORIGINAL ground tileset for the side-scroller (our own art, committed to the repo):
// Terraria-like in style (chunky grass edge over speckled dirt), not copied from any game.
//
//   node scripts/make-ground.mjs                         writes public/assets/world/ground.png
//   node scripts/make-ground.mjs --preview <file.png>    also writes an 8x preview
//
// Sheet: one row of 16x16 frames (see FRAMES below; src/data/world.json refers to them by number).
// The random source is seeded, so the same script always draws the same tiles. Change SEED or the
// palette to redraw.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from './lib/png.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = join(root, 'public/assets/world/ground.png');

const T = 16;
const SEED = 7;

// Warm greens and browns that sit well in front of the sunset backdrop.
const P = {
  grassLight: '#a6e05a',
  grass: '#6cbf3f',
  grassMid: '#4f9d33',
  grassDark: '#356f2a',
  grassEdge: '#24461f', // the dark line where grass meets dirt
  dirtLight: '#b07a4a',
  dirt: '#8f5d36',
  dirtDark: '#6c4226',
  dirtDeep: '#4f2f1c',
  pebble: '#c2a27a',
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
const chance = (p) => rnd() < p;

/** Dirt: base color with lighter clumps (dark lower-right edge), darker clumps and a few pebbles. */
function dirt(c, ox) {
  c.rect(ox, 0, T, T, P.dirt);
  const clumps = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < clumps; i++) {
    const w = 2 + Math.floor(rnd() * 3);
    const h = 2 + Math.floor(rnd() * 2);
    const x = Math.floor(rnd() * (T - w));
    const y = Math.floor(rnd() * (T - h));
    const light = chance(0.55);
    c.rect(ox + x, y, w, h, light ? P.dirtLight : P.dirtDark);
    // shadow under and right of light clumps: the chunky, outlined look
    if (light) {
      c.rect(ox + x + 1, y + h, w, 1, P.dirtDark);
      c.rect(ox + x + w, y + 1, 1, h, P.dirtDark);
    } else {
      c.set(ox + x + w - 1, y + h - 1, P.dirtDeep);
    }
  }
  for (let i = 0; i < 3; i++) if (chance(0.6)) c.set(ox + Math.floor(rnd() * T), Math.floor(rnd() * T), P.pebble);
}

/** Grass edge on top of dirt: a bumpy top, light top rows, a wavy dark line into the dirt, a few drips. */
function grassTop(c, ox) {
  dirt(c, ox);
  for (let x = 0; x < T; x++) {
    const top = chance(0.25) ? 1 : 0; // a dip in the silhouette: sky shows through
    const depth = 4 + (chance(0.4) ? 1 : 0) + (chance(0.15) ? 1 : 0);
    const drip = chance(0.12) ? 2 + Math.floor(rnd() * 2) : 0;
    for (let y = 0; y < top; y++) c.clear(ox + x, y);
    for (let y = top; y < depth + drip; y++) {
      const color = y === top ? P.grassLight : y < 3 ? P.grass : y < depth - 1 ? P.grassMid : P.grassDark;
      c.set(ox + x, y, y >= depth ? P.grassMid : color);
    }
    c.set(ox + x, depth + drip, P.grassEdge);
  }
}

const FRAMES = [
  ['grass top 1', (c, ox) => grassTop(c, ox)], // 0
  ['grass top 2', (c, ox) => grassTop(c, ox)], // 1
  ['grass top 3', (c, ox) => grassTop(c, ox)], // 2
  ['dirt 1', (c, ox) => dirt(c, ox)], // 3
  ['dirt 2', (c, ox) => dirt(c, ox)], // 4
  ['dirt 3', (c, ox) => dirt(c, ox)], // 5
];

const sheet = createCanvas(T * FRAMES.length, T);
FRAMES.forEach(([, draw], i) => draw(sheet, i * T));
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, sheet.toPng());
console.log(`wrote public/assets/world/ground.png (${FRAMES.length} frames of ${T}x${T}: ${FRAMES.map(([n], i) => `${i} ${n}`).join(', ')})`);

// Optional enlarged preview: the frames, then a strip of ground as the game lays it out.
const previewIdx = process.argv.indexOf('--preview');
if (previewIdx > -1 && process.argv[previewIdx + 1]) {
  const scale = 8;
  const cols = 12;
  const prev = createCanvas(Math.max(sheet.width, cols * T) * scale, (T * 4) * scale);
  prev.rect(0, 0, prev.width, prev.height, '#7a5a8c');
  const blit = (frame, tx, ty) => {
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < T; x++) {
        const i = (y * sheet.width + frame * T + x) * 4;
        if (!sheet.data[i + 3]) continue;
        const hex = `#${[0, 1, 2].map((k) => sheet.data[i + k].toString(16).padStart(2, '0')).join('')}`;
        prev.rect((tx * T + x) * scale, (ty * T + y) * scale, scale, scale, hex);
      }
    }
  };
  FRAMES.forEach((_, i) => blit(i, i, 0));
  for (let x = 0; x < cols; x++) {
    blit(x % 3, x, 2);
    blit(3 + ((x * 2) % 3), x, 3);
  }
  writeFileSync(resolve(process.argv[previewIdx + 1]), prev.toPng());
  console.log(`wrote preview ${process.argv[previewIdx + 1]}`);
}
