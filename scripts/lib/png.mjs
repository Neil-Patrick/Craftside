// Minimal RGBA PNG encoder using only Node built-ins.
import { crc32, deflateSync } from 'node:zlib';

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/**
 * @param {number} width
 * @param {number} height
 * @param {Uint8Array} rgba width*height*4 bytes, row-major
 */
export function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  // compression, filter, interlace = 0

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A transparent RGBA canvas with simple drawing helpers. Colors are '#rrggbb'. */
export function createCanvas(width, height) {
  const data = new Uint8Array(width * height * 4);
  const set = (x, y, hex) => {
    if (!hex || x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    data[i] = parseInt(hex.slice(1, 3), 16);
    data[i + 1] = parseInt(hex.slice(3, 5), 16);
    data[i + 2] = parseInt(hex.slice(5, 7), 16);
    data[i + 3] = 255;
  };
  const clear = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 4);
  };
  const rect = (x, y, w, h, hex) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) set(xx, yy, hex);
  };
  return { width, height, data, set, clear, rect, toPng: () => encodePng(width, height, data) };
}
