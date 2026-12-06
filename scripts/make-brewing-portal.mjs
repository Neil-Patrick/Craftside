// Recolors our own Nether portal art (public/assets/portal/portal-frame.png and portal-swirl.png) into the
// Brewing Guide portal: a nether-brick red archway (dark maroon bricks, a lighter edge) and a deep red to
// crimson swirl with bright red-orange highlights. Our own art, derived from our own art; no Minecraft assets.
//
//   node scripts/make-brewing-portal.mjs    writes public/assets/portal/brewing-frame.png and brewing-swirl.png
//
// Each color of the source is replaced through a palette map (same shapes, new colors). A source color that
// is not in the map stops the script, so a redrawn source is never recolored by accident.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { encodePng } from './lib/png.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'public/assets/portal');

// Source color -> new color, darkest to lightest.
const FRAME = {
  '#0b0812': '#1c0507', // deepest outline
  '#120d1d': '#2a090c',
  '#1a1429': '#3a0f13',
  '#231b37': '#4a1519', // main brick
  '#2d2346': '#5a1b1f', // lighter brick
  '#3a2d58': '#6e2328', // mortar and chipped edges
  '#4a3a6e': '#852e33', // brightest brick edge
  '#9b58f0': '#e0452c', // the glowing inner rim
};
const SWIRL = {
  '#2a0f52': '#3a0508', // deep red
  '#3f167a': '#6a0d12',
  '#5a21a6': '#9a1a1f',
  '#7a33d1': '#c9262a', // crimson
  '#9a52ee': '#f2532f', // red-orange
  '#c08cff': '#ff8a4a',
  '#ead6ff': '#ffd9a8', // brightest highlight
};

/** Reads an 8-bit RGBA PNG (no interlace) with Node's zlib. */
function readPng(file) {
  const b = readFileSync(file);
  let w = 0;
  let h = 0;
  const idat = [];
  for (let p = 8; p < b.length; ) {
    const len = b.readUInt32BE(p);
    const type = b.toString('ascii', p + 4, p + 8);
    if (type === 'IHDR') {
      w = b.readUInt32BE(p + 8);
      h = b.readUInt32BE(p + 12);
      if (b[p + 16] !== 8 || b[p + 17] !== 6 || b[p + 20] !== 0) throw new Error(`${file}: expected 8-bit RGBA, not interlaced`);
    }
    if (type === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  const out = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= 4 ? out[y * stride + x - 4] : 0;
      const u = y ? out[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y ? out[(y - 1) * stride + x - 4] : 0;
      let r;
      if (filter === 0) r = v;
      else if (filter === 1) r = v + a;
      else if (filter === 2) r = v + u;
      else if (filter === 3) r = v + ((a + u) >> 1);
      else {
        const p0 = a + u - c;
        const pa = Math.abs(p0 - a);
        const pb = Math.abs(p0 - u);
        const pc = Math.abs(p0 - c);
        r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? u : c);
      }
      out[y * stride + x] = r & 255;
    }
  }
  return { w, h, data: out };
}

const hex = (n) => n.toString(16).padStart(2, '0');

function recolor(name, out, map) {
  const { w, h, data } = readPng(join(dir, name));
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] === 0) continue; // see-through stays so
    const key = `#${hex(data[i * 4])}${hex(data[i * 4 + 1])}${hex(data[i * 4 + 2])}`;
    const to = map[key];
    if (!to) throw new Error(`${name}: no replacement for ${key}; add it to the palette map`);
    data[i * 4] = parseInt(to.slice(1, 3), 16);
    data[i * 4 + 1] = parseInt(to.slice(3, 5), 16);
    data[i * 4 + 2] = parseInt(to.slice(5, 7), 16);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, out), encodePng(w, h, data));
  console.log(`Wrote ${join(dir, out)} (${w}x${h})`);
}

recolor('portal-frame.png', 'brewing-frame.png', FRAME);
recolor('portal-swirl.png', 'brewing-swirl.png', SWIRL);
