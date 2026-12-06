import * as THREE from 'three';

// The grid works in half blocks, so stairs and slabs are exact: half-cell index k covers [k / 2, (k + 1) / 2]
// on each axis. Block boundaries in the export sit at n + 0.5, which are half-cell boundaries too.
const RES = 2; // half-cells per block
const OFFSET = 1024; // half-cell indices from -1024 to 1023 per axis (±512 blocks)
const SPAN = 2048;
const pack = (x: number, y: number, z: number) => ((x + OFFSET) * SPAN + (y + OFFSET)) * SPAN + (z + OFFSET);
const cell = (v: number) => Math.floor(v * RES);
const MAX_DROP = 64 * RES; // half-cells scanned downward before a column counts as empty (the void)
/** Samples across each face at most this far apart (well under a half-cell, so none is skipped). */
const SAMPLE = 0.2;
/** Samples move this far behind the face (into the solid side) and inward from the face's edges. */
const INSET = 0.01;

/**
 * Which half-cells of the island are solid, rebuilt from the exported meshes. The export merges faces into
 * large quads, so every triangle is sampled across its whole area: each sample marks the half-cell just
 * behind the face. The export only has visible faces, so the inside of the island stays hollow; the
 * surface has no holes, so movement only ever stands on the first surface below.
 */
export class BlockGrid {
  private readonly cells = new Set<number>();

  constructor(root: THREE.Object3D, isSolid: (materialName: string) => boolean) {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const n = new THREE.Vector3();
    const v = new THREE.Vector3();
    const center = new THREE.Vector3();
    const p = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3();
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const geo = obj.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      const index = geo.getIndex();
      if (!pos || !nor) return;
      normalMatrix.getNormalMatrix(obj.matrixWorld);
      const materials = [obj.material].flat() as THREE.Material[];
      // Multi-material meshes come as groups; a single material covers everything.
      const groups = geo.groups.length ? geo.groups : [{ start: 0, count: index ? index.count : pos.count, materialIndex: 0 }];
      for (const group of groups) {
        const mat = materials[group.materialIndex ?? 0];
        if (!mat || !isSolid(mat.name)) continue;
        for (let t = group.start; t < group.start + group.count; t += 3) {
          const at = (k: number) => (index ? index.getX(t + k) : t + k);
          a.fromBufferAttribute(pos, at(0)).applyMatrix4(obj.matrixWorld);
          b.fromBufferAttribute(pos, at(1)).applyMatrix4(obj.matrixWorld);
          c.fromBufferAttribute(pos, at(2)).applyMatrix4(obj.matrixWorld);
          n.set(0, 0, 0);
          for (let k = 0; k < 3; k++) n.add(v.fromBufferAttribute(nor, at(k)));
          n.applyMatrix3(normalMatrix).normalize();
          center.copy(a).add(b).add(c).divideScalar(3);
          const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / SAMPLE));
          for (let i = 0; i <= steps; i++) {
            for (let j = 0; j <= steps - i; j++) {
              // a + (b - a) i/s + (c - a) j/s, nudged toward the middle (edges on block boundaries
              // must not spill into the neighbor) and behind the face.
              p.copy(a).addScaledVector(v.subVectors(b, a), i / steps).addScaledVector(v.subVectors(c, a), j / steps);
              const d = p.distanceTo(center);
              if (d > INSET) p.addScaledVector(v.subVectors(center, p), INSET / d);
              p.addScaledVector(n, -INSET);
              this.cells.add(pack(cell(p.x), cell(p.y), cell(p.z)));
            }
          }
        }
      }
    });
  }

  /** Number of solid half-cells. */
  get size(): number {
    return this.cells.size;
  }

  /** True when the point (world units) is inside a solid half-cell. */
  solidAt(x: number, y: number, z: number): boolean {
    return this.cells.has(pack(cell(x), cell(y), cell(z)));
  }

  /** Height of the first surface at or below `maxY` in the column containing (x, z); null over the void. */
  groundAt(x: number, z: number, maxY: number): number | null {
    const cx = cell(x);
    const cz = cell(z);
    const start = Math.floor(maxY * RES + 1e-4) - 1; // the highest half-cell whose top is at or below maxY
    for (let y = start; y > start - MAX_DROP; y--) if (this.cells.has(pack(cx, y, cz))) return (y + 1) / RES;
    return null;
  }

  /**
   * True when the straight line from `from` to `to` passes through a solid half-cell, ignoring its last
   * `stopShort` world units (so what surrounds the target itself, like the ground it stands on, does not
   * count). An exact grid walk (Amanatides and Woo): every half-cell the line touches is checked once, so
   * thin walls (solids are shells one half-cell thick) are never stepped over. No allocation.
   */
  segmentBlocked(from: THREE.Vector3, to: THREE.Vector3, stopShort = 0): boolean {
    const ox = from.x * RES;
    const oy = from.y * RES;
    const oz = from.z * RES;
    const dx = to.x * RES - ox;
    const dy = to.y * RES - oy;
    const dz = to.z * RES - oz;
    const length = Math.hypot(dx, dy, dz);
    if (length === 0) return false;
    const end = 1 - (stopShort * RES) / length; // along the line, 0 = from, 1 = to
    if (end <= 0) return false;
    let x = Math.floor(ox);
    let y = Math.floor(oy);
    let z = Math.floor(oz);
    const stepX = Math.sign(dx);
    const stepY = Math.sign(dy);
    const stepZ = Math.sign(dz);
    // Line parameter per whole cell on each axis, and where the next cell boundary on each axis is crossed.
    const deltaX = stepX ? 1 / Math.abs(dx) : Infinity;
    const deltaY = stepY ? 1 / Math.abs(dy) : Infinity;
    const deltaZ = stepZ ? 1 / Math.abs(dz) : Infinity;
    let nextX = stepX > 0 ? (x + 1 - ox) * deltaX : stepX < 0 ? (ox - x) * deltaX : Infinity;
    let nextY = stepY > 0 ? (y + 1 - oy) * deltaY : stepY < 0 ? (oy - y) * deltaY : Infinity;
    let nextZ = stepZ > 0 ? (z + 1 - oz) * deltaZ : stepZ < 0 ? (oz - z) * deltaZ : Infinity;
    for (;;) {
      if (this.cells.has(pack(x, y, z))) return true;
      if (nextX <= nextY && nextX <= nextZ) {
        if (nextX > end) return false;
        x += stepX;
        nextX += deltaX;
      } else if (nextY <= nextZ) {
        if (nextY > end) return false;
        y += stepY;
        nextY += deltaY;
      } else {
        if (nextZ > end) return false;
        z += stepZ;
        nextZ += deltaZ;
      }
    }
  }

  /** True when no solid half-cell overlaps the vertical span (bottom, top) in the column containing (x, z). */
  clear(x: number, z: number, bottom: number, top: number): boolean {
    const cx = cell(x);
    const cz = cell(z);
    for (let y = Math.floor(bottom * RES); y < Math.ceil(top * RES); y++) if (this.cells.has(pack(cx, y, cz))) return false;
    return true;
  }
}

export interface Body {
  radius: number;
  height: number;
  /** Highest ledge walked onto without jumping (stairs and slabs). */
  stepUp: number;
}

const CORNERS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;

/** Highest ground under the body's four corners, at or below `maxY`; null when a corner is over the void. */
export function groundUnder(grid: BlockGrid, body: Body, x: number, z: number, maxY: number): number | null {
  let ground = -Infinity;
  for (const [sx, sz] of CORNERS) {
    const g = grid.groundAt(x + sx * body.radius, z + sz * body.radius, maxY);
    if (g === null) return null;
    if (g > ground) ground = g;
  }
  return ground;
}

/** True when the body fits with its feet at `feet` (nothing solid from just above the feet to the head). */
export function fits(grid: BlockGrid, body: Body, x: number, z: number, feet: number): boolean {
  for (const [sx, sz] of CORNERS) {
    if (!grid.clear(x + sx * body.radius, z + sz * body.radius, feet + 0.01, feet + body.height)) return false;
  }
  return true;
}
