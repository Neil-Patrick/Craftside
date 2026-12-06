import * as THREE from 'three';
import { ISLAND } from '../data/island';

/** Each piece's rhythm, from the block column it hangs in (a candle and its flame share one). */
const phaseOf = (x: number, z: number) => {
  const h = Math.sin(Math.round(x) * 12.9898 + Math.round(z) * 78.233) * 43758.5453;
  return (h - Math.floor(h)) * Math.PI * 2;
};

/**
 * Splits a merged mesh into its pieces (triangles connected through shared vertex positions) and gives
 * every vertex its piece's phase, as the `floatPhase` attribute. Returns the number of pieces.
 */
function tagPieces(mesh: THREE.Mesh): number {
  const geo = mesh.geometry as THREE.BufferGeometry;
  const pos = geo.getAttribute('position');
  const index = geo.getIndex();
  const n = pos.count;
  // Vertices at the same place are one (the export splits them per face).
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const union = (a: number, b: number) => {
    parent[find(a)] = find(b);
  };
  const byPlace = new Map<string, number>();
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${Math.round(v.x * 1000)},${Math.round(v.y * 1000)},${Math.round(v.z * 1000)}`;
    const same = byPlace.get(key);
    if (same === undefined) byPlace.set(key, i);
    else union(i, same);
  }
  const triCount = index ? index.count : n;
  for (let t = 0; t < triCount; t += 3) {
    const a = index ? index.getX(t) : t;
    union(a, index ? index.getX(t + 1) : t + 1);
    union(a, index ? index.getX(t + 2) : t + 2);
  }
  // Each piece's center in world space, then its phase.
  mesh.updateWorldMatrix(true, false);
  const sums = new Map<number, { x: number; z: number; count: number }>();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    const root = find(i);
    const s = sums.get(root) ?? { x: 0, z: 0, count: 0 };
    s.x += v.x;
    s.z += v.z;
    s.count++;
    sums.set(root, s);
  }
  const phases = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = sums.get(find(i))!;
    phases[i] = phaseOf(s.x / s.count, s.z / s.count);
  }
  geo.setAttribute('floatPhase', new THREE.BufferAttribute(phases, 1));
  return sums.size;
}

/**
 * Floating candles, end rods and glass panes bob up and down, each in its own rhythm. The pieces are merged
 * into one mesh per material in the export, so the motion is a vertex-shader offset (no CPU work per frame);
 * the candle flames (separate objects) follow their candle's rhythm.
 */
export class Floaters {
  private readonly time = { value: 0 };
  private readonly amplitude: { value: number } = { value: ISLAND.float.amplitude };
  private readonly flames: { obj: THREE.Object3D; baseY: number; phase: number }[];
  /** Number of floating pieces found (candles, rods, panes). */
  pieces = 0;
  readonly meshes: THREE.Mesh[] = [];

  constructor(root: THREE.Object3D, flames: THREE.Object3D[]) {
    const { materials } = ISLAND.float;
    const speed = (Math.PI * 2) / ISLAND.float.period;
    const q = new THREE.Quaternion();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = [obj.material].flat() as THREE.Material[];
      if (!mats.every((m) => materials.test(m.name))) return;
      this.pieces += tagPieces(obj);
      this.meshes.push(obj);
      // World up in the mesh's own space (the export's meshes are turned from Blender's z-up).
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(obj.getWorldQuaternion(q).invert());
      for (const mat of mats) {
        mat.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, { floatTime: this.time, floatAmplitude: this.amplitude, floatUp: { value: up } });
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              '#include <common>\nattribute float floatPhase;\nuniform float floatTime;\nuniform float floatAmplitude;\nuniform vec3 floatUp;',
            )
            .replace(
              '#include <begin_vertex>',
              `#include <begin_vertex>\ntransformed += floatUp * sin(floatTime * ${speed.toFixed(4)} + floatPhase) * floatAmplitude;`,
            );
        };
        mat.customProgramCacheKey = () => 'craftside-float';
        mat.needsUpdate = true;
      }
    });
    this.flames = flames.map((obj) => {
      const w = obj.getWorldPosition(new THREE.Vector3());
      return { obj, baseY: obj.position.y, phase: phaseOf(w.x, w.z) };
    });
  }

  /** Reduced motion: everything holds still. */
  setReducedMotion(reduced: boolean): void {
    this.amplitude.value = reduced ? 0 : ISLAND.float.amplitude;
    if (reduced) for (const f of this.flames) f.obj.position.y = f.baseY;
  }

  update(dt: number): void {
    if (!this.amplitude.value) return;
    this.time.value += dt;
    const speed = (Math.PI * 2) / ISLAND.float.period;
    for (const f of this.flames) f.obj.position.y = f.baseY + Math.sin(this.time.value * speed + f.phase) * this.amplitude.value;
  }
}
