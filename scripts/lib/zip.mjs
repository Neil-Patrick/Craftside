// Minimal read-only ZIP reader (enough for a Minecraft .jar) using only Node built-ins.
// Supports stored (0) and deflated (8) entries. ZIP64 is not supported and is reported clearly.
import { readFileSync } from 'node:fs';
import { inflateRawSync, crc32 } from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

/** Opens a zip file and returns its entries plus a function to read one entry's bytes. */
export function openZip(path) {
  const buf = readFileSync(path);

  // End of central directory: last 22 bytes, plus up to 64 KiB of comment.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(`Not a valid zip/jar file: ${path}`);

  const count = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOffset === 0xffffffff) {
    throw new Error(`ZIP64 archives are not supported: ${path}`);
  }

  /** @type {Map<string, {method:number, compSize:number, size:number, crc:number, localOffset:number}>} */
  const entries = new Map();
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== CENTRAL_SIG) throw new Error(`Corrupt central directory in ${path}`);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    entries.set(name, { method, compSize, size, crc, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }

  function read(name) {
    const e = entries.get(name);
    if (!e) throw new Error(`Entry not found: ${name}`);
    const lp = e.localOffset;
    if (buf.readUInt32LE(lp) !== LOCAL_SIG) throw new Error(`Corrupt local header for ${name}`);
    const start = lp + 30 + buf.readUInt16LE(lp + 26) + buf.readUInt16LE(lp + 28);
    const raw = buf.subarray(start, start + e.compSize);
    let data;
    if (e.method === 0) data = Buffer.from(raw);
    else if (e.method === 8) data = inflateRawSync(raw);
    else throw new Error(`Unsupported compression method ${e.method} for ${name}`);
    if (data.length !== e.size || crc32(data) !== e.crc) {
      throw new Error(`Checksum mismatch for ${name}; the jar may be damaged`);
    }
    return data;
  }

  return { names: [...entries.keys()], read };
}
