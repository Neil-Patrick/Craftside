// Generates the two ORIGINAL player sprite sheets (our own art, committed to the repo).
//
//   node scripts/make-characters.mjs            writes public/assets/characters/*.png
//   node scripts/make-characters.mjs --preview <file.png>   also writes an 8x preview sheet
//
// Sheet layout: 6 frames of 16x32 in one row, facing right (the game flips for left).
//   0-1 idle, 2-5 walk.
// Edit the palettes and head maps below to change the art, then run the script again.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas } from './lib/png.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public/assets/characters');

const FRAME_W = 16;
const FRAME_H = 32;

// Head maps: 8x8, facing right. Legend keys map to palette entries; '.' is transparent.
const HEAD_SHORT_HAIR = [
  'HHHHHHHH',
  'HHHHHHHH',
  'HHHSSSSS',
  'hHSSSSSS',
  'hHSSSWPS',
  'hsSSSSSS',
  'ssSSSSMS',
  'ssSSSSSS',
];

const HEAD_LONG_HAIR = [
  'HHHHHHHH',
  'HHHHHHHH',
  'HHHHHSSS',
  'HHHSSSSS',
  'hHHSSWPS',
  'hHSSSSSS',
  'hhSSSSMS',
  'hhsSSSSS',
];

const CHARACTERS = [
  {
    id: 'builder-m',
    head: HEAD_SHORT_HAIR,
    braid: false,
    palette: {
      H: '#1f1a1c', h: '#141012', // hair
      S: '#c68863', s: '#a56d4c', // skin
      W: '#f4f0e8', P: '#2a1f1a', M: '#8a4e39', // eye white, pupil, mouth
      top: '#b8862b', topShade: '#8f6520', topDetail: '#efe3c4', // ochre jacket, cream shirt
      belt: '#4a3324',
      legs: '#4a4a5a', legsShade: '#363642',
      shoes: '#5a3a22', shoesShade: '#3f2817',
    },
  },
  {
    id: 'builder-f',
    head: HEAD_LONG_HAIR,
    braid: true,
    palette: {
      H: '#3a2340', h: '#28172d',
      S: '#8d5a3b', s: '#734630',
      W: '#f4f0e8', P: '#1d1411', M: '#5e2f24',
      top: '#8e3b6e', topShade: '#6c2b53', topDetail: '#e0b84f', // plum tunic, gold collar
      belt: '#3d2433',
      legs: '#a68a64', legsShade: '#86704f',
      shoes: '#3a2a22', shoesShade: '#271c17',
    },
  },
];

// Frame poses. swing > 0 moves the foot/hand forward (to the right).
const FRAMES = [
  { name: 'idle-0', legSwing: 0, armSwing: 0, bob: 0 },
  { name: 'idle-1', legSwing: 0, armSwing: 0, bob: 1 },
  { name: 'walk-0', legSwing: 3, armSwing: -2, bob: 0 },
  { name: 'walk-1', legSwing: 0, armSwing: 0, bob: -1 },
  { name: 'walk-2', legSwing: -3, armSwing: 2, bob: 0 },
  { name: 'walk-3', legSwing: 0, armSwing: 0, bob: -1 },
];

/** Draws a limb of width w from (x, y) downwards, its lower end shifted by `swing` pixels. */
function limb(c, x, y, w, len, swing, colorAt) {
  for (let row = 0; row < len; row++) {
    const off = Math.round((swing * row) / (len - 1));
    for (let col = 0; col < w; col++) c.set(x + col + off, y + row, colorAt(row, col));
  }
  return x + Math.round(swing); // x of the lower end
}

function drawFrame(c, ox, ch, pose) {
  const p = ch.palette;
  const groundY = FRAME_H - 1;
  const legLen = 11;
  const hipY = groundY - legLen + 1; // legs touch the bottom row
  const torsoTop = hipY - 11 + Math.max(0, pose.bob); // idle bob sinks the upper body
  const lift = Math.min(0, pose.bob); // walk bob lifts the upper body
  const headTop = torsoTop - 8 + lift;
  const shoulderY = torsoTop + lift;

  const legColor = (shade) => (row, col) => {
    if (row >= legLen - 2) return shade ? p.shoesShade : row === legLen - 1 && col === 2 ? p.shoesShade : p.shoes;
    return shade ? p.legsShade : col === 0 ? p.legsShade : p.legs;
  };

  // Braid hangs behind everything.
  if (ch.braid) {
    for (let y = headTop + 3; y <= torsoTop + 6 + lift; y++) {
      c.set(ox + 3, y, (y - headTop) % 3 === 0 ? p.h : p.H);
      c.set(ox + 4, y, p.H);
    }
  }

  // Back arm (darker, mostly hidden), back leg, front leg
  limb(c, ox + 6, shoulderY + 1, 3, 10, -pose.armSwing, (row) => (row >= 8 ? p.s : p.topShade));
  const backFoot = limb(c, ox + 6, hipY, 3, legLen, -pose.legSwing, legColor(true));
  c.set(backFoot + 3, groundY, pose.legSwing === 0 ? undefined : p.shoesShade); // toe
  const frontFoot = limb(c, ox + 7, hipY, 3, legLen, pose.legSwing, legColor(false));
  c.set(frontFoot + 3, groundY, p.shoes); // toe points forward

  // Torso: 6 wide, 11 tall, back column shaded, front shows shirt/trim, belt at bottom
  const torsoY = shoulderY;
  const torsoH = hipY - torsoY;
  c.rect(ox + 5, torsoY, 6, torsoH, p.top);
  c.rect(ox + 5, torsoY, 1, torsoH, p.topShade);
  if (ch.braid) {
    c.rect(ox + 6, torsoY, 5, 1, p.topDetail); // collar
  } else {
    c.rect(ox + 10, torsoY, 1, torsoH - 1, p.topDetail); // open jacket, shirt visible
  }
  c.rect(ox + 5, hipY - 1, 6, 1, p.belt);

  // Head
  ch.head.forEach((line, row) => {
    [...line].forEach((key, col) => {
      if (key !== '.') c.set(ox + 4 + col, headTop + row, p[key]);
    });
  });

  // Front arm on top: sleeve then hand
  limb(c, ox + 7, shoulderY + 1, 3, 10, pose.armSwing, (row, col) =>
    row >= 8 ? (col === 0 ? p.s : p.S) : col === 0 ? p.topShade : p.top,
  );
}

function makeSheet(ch) {
  const c = createCanvas(FRAME_W * FRAMES.length, FRAME_H);
  FRAMES.forEach((pose, i) => drawFrame(c, i * FRAME_W, ch, pose));
  return c;
}

mkdirSync(outDir, { recursive: true });
const sheets = CHARACTERS.map((ch) => {
  const sheet = makeSheet(ch);
  writeFileSync(join(outDir, `${ch.id}.png`), sheet.toPng());
  console.log(`wrote public/assets/characters/${ch.id}.png (${sheet.width}x${sheet.height}, ${FRAMES.length} frames)`);
  return sheet;
});

// Optional enlarged preview on a dark background, for reviewing the art (not committed).
const previewIdx = process.argv.indexOf('--preview');
if (previewIdx > -1 && process.argv[previewIdx + 1]) {
  const scale = 8;
  const pad = 4;
  const w = (FRAME_W * FRAMES.length + pad * 2) * scale;
  const h = (FRAME_H * sheets.length + pad * (sheets.length + 1)) * scale;
  const prev = createCanvas(w, h);
  prev.rect(0, 0, w, h, '#14111c');
  sheets.forEach((s, si) => {
    const oy = (pad + si * (FRAME_H + pad)) * scale;
    for (let y = 0; y < s.height; y++) {
      for (let x = 0; x < s.width; x++) {
        const i = (y * s.width + x) * 4;
        // checker the frame cells lightly so frame bounds are visible
        const cell = Math.floor(x / FRAME_W) % 2 ? '#1e1a29' : '#231e31';
        const hex = s.data[i + 3]
          ? `#${[0, 1, 2].map((k) => s.data[i + k].toString(16).padStart(2, '0')).join('')}`
          : cell;
        prev.rect(pad * scale + x * scale, oy + y * scale, scale, scale, hex);
      }
    }
  });
  writeFileSync(resolve(process.argv[previewIdx + 1]), prev.toPng());
  console.log(`wrote preview ${process.argv[previewIdx + 1]}`);
}
