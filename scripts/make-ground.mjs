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
  // Spawn platform: polished stone bricks, a cool grey that stands apart from grass and dirt.
  stoneLight: '#c9c6d3',
  stone: '#a19eae',
  stoneMid: '#878494',
  stoneDark: '#6b6878',
  mortar: '#4a4756',
  // Lantern posts: dark iron, warm light.
  iron: '#2e2b36',
  ironLight: '#55505f',
  flame: '#ffd76a',
  flameHot: '#fff4c2',
  glass: '#ffb347',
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

/**
 * Stone bricks (two courses of 8px bricks, the upper course offset by half a brick), with a polished top
 * edge when `top`; `edge` darkens the left or right side so the platform has clear ends.
 */
function stoneBricks(c, ox, { top = false, edge = null, dark = false } = {}) {
  const base = dark ? P.stoneMid : P.stone;
  c.rect(ox, 0, T, T, base);
  for (let course = 0; course < 2; course++) {
    const y0 = course * 8;
    const shift = course === 0 ? 4 : 0;
    // mortar line under the course and between bricks
    c.rect(ox, y0 + 7, T, 1, P.mortar);
    for (let x = shift; x < T; x += 8) c.rect(ox + x, y0, 1, 7, P.mortar);
    // each brick: light top-left rim, dark bottom-right rim, a little speckle
    for (let bx = shift - 8; bx < T; bx += 8) {
      for (let x = Math.max(0, bx + 1); x < Math.min(T, bx + 8); x++) {
        c.set(ox + x, y0, dark ? P.stone : P.stoneLight);
        c.set(ox + x, y0 + 6, P.stoneDark);
      }
      for (let i = 0; i < 2; i++) {
        const x = bx + 2 + Math.floor(rnd() * 5);
        if (x > 0 && x < T) c.set(ox + x, y0 + 2 + Math.floor(rnd() * 3), chance(0.5) ? P.stoneMid : P.stoneLight);
      }
    }
  }
  if (top) {
    // a polished slab edge to stand on
    c.rect(ox, 0, T, 1, P.stoneLight);
    c.rect(ox, 1, T, 1, P.stone);
    c.rect(ox, 2, T, 1, P.mortar);
  }
  if (edge === 'left') c.rect(ox, 0, 1, T, P.mortar);
  if (edge === 'right') c.rect(ox + T - 1, 0, 1, T, P.mortar);
}

/** Lantern post, bottom tile: an iron pole on a small stone foot (transparent around it). */
function lanternPost(c, ox) {
  c.rect(ox + 7, 0, 2, 13, P.iron);
  c.rect(ox + 7, 0, 1, 13, P.ironLight);
  c.rect(ox + 5, 13, 6, 1, P.stoneLight);
  c.rect(ox + 4, 14, 8, 2, P.stone);
  c.rect(ox + 4, 15, 8, 1, P.stoneDark);
}

/** Lantern post, top tile: a hanging iron lantern with a warm flame (transparent around it). */
function lanternTop(c, ox) {
  c.rect(ox + 7, 13, 2, 3, P.iron); // the pole continues
  c.rect(ox + 5, 2, 6, 1, P.iron); // roof
  c.rect(ox + 6, 1, 4, 1, P.iron);
  c.rect(ox + 7, 0, 2, 1, P.ironLight);
  c.rect(ox + 4, 3, 8, 9, P.iron); // cage
  c.rect(ox + 5, 4, 6, 7, P.glass);
  c.rect(ox + 6, 5, 4, 5, P.flame);
  c.rect(ox + 7, 6, 2, 3, P.flameHot);
  c.rect(ox + 7, 3, 2, 9, P.iron); // the cage's middle bar in front of the flame
  c.rect(ox + 5, 12, 6, 1, P.iron);
}

const FRAMES = [
  ['grass top 1', (c, ox) => grassTop(c, ox)], // 0
  ['grass top 2', (c, ox) => grassTop(c, ox)], // 1
  ['grass top 3', (c, ox) => grassTop(c, ox)], // 2
  ['dirt 1', (c, ox) => dirt(c, ox)], // 3
  ['dirt 2', (c, ox) => dirt(c, ox)], // 4
  ['dirt 3', (c, ox) => dirt(c, ox)], // 5
  // Spawn platform (appended: the frames above keep their seeded look)
  ['stone top left', (c, ox) => stoneBricks(c, ox, { top: true, edge: 'left' })], // 6
  ['stone top', (c, ox) => stoneBricks(c, ox, { top: true })], // 7
  ['stone top right', (c, ox) => stoneBricks(c, ox, { top: true, edge: 'right' })], // 8
  ['stone foundation', (c, ox) => stoneBricks(c, ox, { dark: true })], // 9
  ['lantern post', (c, ox) => lanternPost(c, ox)], // 10
  ['lantern', (c, ox) => lanternTop(c, ox)], // 11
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
