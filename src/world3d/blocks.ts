import * as THREE from 'three';

// Block cells are whole units: cell (x, y, z) is the cube centered on those integers, so its top is y + 0.5.
const OFFSET = 512; // cell coordinates from -512 to 511 per axis
const pack = (x: number, y: number, z: number) => ((x + OFFSET) * 1024 + (y + OFFSET)) * 1024 + (z + OFFSET);
const MAX_DROP = 64; // cells scanned downward before a column counts as empty (the void)

/**
 * Which cells of the island hold a solid block, rebuilt from the exported meshes: every face belongs to
 * the block behind it (face center minus half a unit along its normal). The export only has visible
 * faces, so the inside of the island is hollow here: movement only ever stands on the first block below.
 */
export class BlockGrid {
  private readonly cells = new Set<number>();

  constructor(root: THREE.Object3D, isSolid: (materialName: string) => boolean) {
    const a = new THREE.Vector3();
    const n = new THREE.Vector3();
    const v = new THREE.Vector3();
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
          a.set(0, 0, 0);
          n.set(0, 0, 0);
          for (let k = 0; k < 3; k++) {
            const i = index ? index.getX(t + k) : t + k;
            a.add(v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld));
            n.add(v.fromBufferAttribute(nor, i));
          }
          a.divideScalar(3).addScaledVector(n.applyMatrix3(normalMatrix).normalize(), -0.5);
          this.cells.add(pack(Math.round(a.x), Math.round(a.y), Math.round(a.z)));
        }
      }
    });
  }

  get size(): number {
    return this.cells.size;
  }

  solid(x: number, y: number, z: number): boolean {
    return this.cells.has(pack(x, y, z));
  }

  /** Height of the first block top at or below `maxY` in the column containing (x, z); null over the void. */
  groundAt(x: number, z: number, maxY: number): number | null {
    const cx = Math.round(x);
    const cz = Math.round(z);
    const start = Math.floor(maxY - 0.5 + 1e-4);
    for (let y = start; y > start - MAX_DROP; y--) if (this.solid(cx, y, cz)) return y + 0.5;
    return null;
  }

  /** True when no block overlaps the vertical span [bottom, top] in the column containing (x, z). */
  clear(x: number, z: number, bottom: number, top: number): boolean {
    const cx = Math.round(x);
    const cz = Math.round(z);
    for (let y = Math.floor(bottom - 0.5) + 1; y <= Math.ceil(top + 0.5) - 1; y++) if (this.solid(cx, y, cz)) return false;
    return true;
  }
}

export interface Body {
  radius: number;
  height: number;
  stepUp: number;
}

const CORNERS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;

/**
 * Where the feet end up when standing at (x, z) after coming from height `feet`: the highest ground under
 * the body's four corners, at most `stepUp` higher; null when blocked (wall, low ceiling, void edge).
 */
export function standAt(grid: BlockGrid, body: Body, x: number, z: number, feet: number): number | null {
  let ground = -Infinity;
  for (const [sx, sz] of CORNERS) {
    const g = grid.groundAt(x + sx * body.radius, z + sz * body.radius, feet + body.stepUp);
    if (g === null) return null; // a corner over the void: stay on the island
    if (g > ground) ground = g;
  }
  for (const [sx, sz] of CORNERS) {
    if (!grid.clear(x + sx * body.radius, z + sz * body.radius, ground + 0.01, ground + body.height)) return null;
  }
  return ground;
}
