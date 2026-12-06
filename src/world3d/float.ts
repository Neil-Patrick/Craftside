import * as THREE from 'three';
import { ISLAND } from '../data/island';
import type { BlockGrid } from './blocks';

const TAU = Math.PI * 2;

/** A repeatable 0..1 value per block column (a candle, its flame and the pane it stands on share one). */
const hash = (x: number, z: number, salt: number) => {
  const h = Math.sin(Math.round(x) * 12.9898 + Math.round(z) * 78.233 + salt * 37.719) * 43758.5453;
  return h - Math.floor(h);
};
const columnKey = (x: number, z: number) => `${Math.round(x)},${Math.round(z)}`;

/** How a column moves: phase, pace, spin (radians per second, either way round). */
interface Rhythm {
  phase: number;
  speed: number;
  spin: number;
  pivot: THREE.Vector3;
}

function rhythmOf(x: number, z: number, pivot: THREE.Vector3): Rhythm {
  const F = ISLAND.float;
  const direction = hash(x, z, 3) < 0.5 ? -1 : 1;
  return {
    phase: hash(x, z, 0) * TAU,
    speed: THREE.MathUtils.lerp(F.speedRange[0], F.speedRange[1], hash(x, z, 1)),
    spin: (direction * TAU) / (F.spinPeriod * THREE.MathUtils.lerp(0.7, 1.3, hash(x, z, 2))),
    pivot,
  };
}

/** One connected piece of a merged mesh (a candle group, a rod, a pane), in world space. */
interface Piece {
  mesh: THREE.Mesh;
  root: number;
  box: THREE.Box3;
  airborne: boolean;
  rhythm?: Rhythm;
}

/**
 * Splits a merged mesh into its pieces (triangles connected through shared vertex positions). Returns each
 * vertex's piece (root index) and the pieces' world bounds.
 */
function splitPieces(mesh: THREE.Mesh): { rootOf: Int32Array; boxes: Map<number, THREE.Box3> } {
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
  mesh.updateWorldMatrix(true, false);
  const rootOf = new Int32Array(n);
  const boxes = new Map<number, THREE.Box3>();
  for (let i = 0; i < n; i++) {
    const root = (rootOf[i] = find(i));
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    let box = boxes.get(root);
    if (!box) boxes.set(root, (box = new THREE.Box3()));
    box.expandByPoint(v);
  }
  return { rootOf, boxes };
}

/** True when a block is right under the piece (at its middle or a corner of its footprint). */
function rests(box: THREE.Box3, support: BlockGrid): boolean {
  const y = box.min.y - 0.05;
  const inset = 0.02;
  const xs = [box.min.x + inset, (box.min.x + box.max.x) / 2, box.max.x - inset];
  const zs = [box.min.z + inset, (box.min.z + box.max.z) / 2, box.max.z - inset];
  return xs.some((x) => zs.some((z) => support.solidAt(x, y, z)));
}

/** GLSL: the same motion as Floaters.move, in world space, about the column's pivot. */
function shaderChunks(): { common: string; normal: string; vertex: string } {
  const F = ISLAND.float;
  const f = (x: number) => x.toFixed(5);
  const common = /* glsl */ `
attribute vec4 floatParams; // phase, speed, spin, airborne
attribute vec3 floatPivot;  // world space
uniform float floatTime;
uniform float floatOn;
mat3 floatAxisAngle(vec3 a, float angle) {
  float c = cos(angle), s = sin(angle), t = 1.0 - c;
  return mat3(
    t * a.x * a.x + c, t * a.x * a.y + s * a.z, t * a.x * a.z - s * a.y,
    t * a.x * a.y - s * a.z, t * a.y * a.y + c, t * a.y * a.z + s * a.x,
    t * a.x * a.z + s * a.y, t * a.y * a.z - s * a.x, t * a.z * a.z + c);
}
mat3 floatRotation() {
  float s = floatTime * floatParams.y + floatParams.x;
  float dir = floatTime * floatParams.y * 0.3 + floatParams.x;
  mat3 tilt = floatAxisAngle(vec3(cos(dir), 0.0, sin(dir)), floatOn * ${f(F.tilt)} * sin(floatTime * floatParams.y * ${f(TAU / F.tiltPeriod)} + floatParams.x));
  mat3 spin = floatAxisAngle(vec3(0.0, 1.0, 0.0), floatOn * floatParams.z * floatTime);
  return tilt * spin;
}
vec3 floatOffset() {
  float s = floatTime * floatParams.y;
  float ph = floatParams.x;
  float bob = ${f(F.bob)} * sin(s * ${f(TAU / F.period)} + ph) + ${f(F.bob2)} * sin(s * ${f((TAU / F.period) * 2.3)} + ph * 1.7);
  float d = s * ${f(TAU / F.driftPeriod)};
  return floatOn * vec3(${f(F.drift)} * sin(d + ph), bob, ${f(F.drift)} * cos(d * 0.7 + ph * 1.3));
}`;
  const normal = /* glsl */ `
if (floatParams.w > 0.5) {
  mat3 floatModel = mat3(modelMatrix);
  objectNormal = inverse(floatModel) * (floatRotation() * (floatModel * objectNormal));
}`;
  const vertex = /* glsl */ `
if (floatParams.w > 0.5) {
  vec3 floatWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  floatWorld = floatPivot + floatRotation() * (floatWorld - floatPivot) + floatOffset();
  transformed = (inverse(modelMatrix) * vec4(floatWorld, 1.0)).xyz;
}`;
  return { common, normal, vertex };
}

/**
 * Floating candles, end rods and glass: the pieces that hang in the air (nothing under them) bob, drift in
 * a small loop, sway and slowly turn, each column in its own rhythm; those standing on a block stay put.
 * The pieces are merged into one mesh per material in the export, so the motion is done in the vertex
 * shader (no CPU work per frame for them); the candle flames (separate objects) follow their candle.
 */
export class Floaters {
  private readonly time = { value: 0 };
  private readonly on = { value: 1 };
  private readonly flames: { obj: THREE.Object3D; base: THREE.Vector3; world: THREE.Vector3; rhythm: Rhythm; toParent: THREE.Matrix4 }[] = [];
  /** Pieces hanging in the air (they move) and standing on a block (still). */
  floating = 0;
  resting = 0;
  readonly meshes: THREE.Mesh[] = [];
  private readonly q = new THREE.Quaternion();
  private readonly qSpin = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private static readonly UP = new THREE.Vector3(0, 1, 0);

  constructor(root: THREE.Object3D, flames: THREE.Object3D[], support: BlockGrid) {
    const { materials } = ISLAND.float;
    const pieces: Piece[] = [];
    const split = new Map<THREE.Mesh, Int32Array>();
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = [obj.material].flat() as THREE.Material[];
      if (!mats.every((m) => materials.test(m.name))) return;
      const { rootOf, boxes } = splitPieces(obj);
      split.set(obj, rootOf);
      this.meshes.push(obj);
      for (const [r, box] of boxes) pieces.push({ mesh: obj, root: r, box, airborne: !rests(box, support) });
    });

    // Parts of one block (a candle and its wick) stand or float together: if one rests, the block rests.
    const blockOf = (p: Piece) => `${columnKey(...xz(p.box.getCenter(center)))},${Math.floor(p.box.min.y - 0.5 + 1e-3)}`;
    const center = new THREE.Vector3();
    const restingBlocks = new Set(pieces.filter((p) => !p.airborne).map(blockOf));
    for (const p of pieces) if (restingBlocks.has(blockOf(p))) p.airborne = false;

    // A column's airborne pieces (a candle on a floating pane, say) move as one, about their middle.
    const columns = new Map<string, THREE.Box3>();
    for (const p of pieces) {
      if (!p.airborne) continue;
      p.box.getCenter(center);
      const key = columnKey(center.x, center.z);
      columns.set(key, (columns.get(key) ?? new THREE.Box3()).union(p.box));
    }
    const rhythms = new Map<string, Rhythm>();
    for (const [key, box] of columns) {
      const mid = box.getCenter(new THREE.Vector3());
      rhythms.set(key, rhythmOf(mid.x, mid.z, mid));
    }
    for (const p of pieces) {
      if (p.airborne) p.rhythm = rhythms.get(columnKey(...xz(p.box.getCenter(center))));
      if (p.airborne) this.floating++;
      else this.resting++;
    }

    // Per vertex: its piece's rhythm (or still), as attributes the shader reads.
    const { common, normal, vertex } = shaderChunks();
    for (const mesh of this.meshes) {
      const rootOf = split.get(mesh)!;
      const byRoot = new Map(pieces.filter((p) => p.mesh === mesh).map((p) => [p.root, p]));
      const params = new Float32Array(rootOf.length * 4);
      const pivots = new Float32Array(rootOf.length * 3);
      for (let i = 0; i < rootOf.length; i++) {
        const r = byRoot.get(rootOf[i])?.rhythm;
        if (!r) continue; // standing on a block: still
        params.set([r.phase, r.speed, r.spin, 1], i * 4);
        pivots.set([r.pivot.x, r.pivot.y, r.pivot.z], i * 3);
      }
      const geo = mesh.geometry as THREE.BufferGeometry;
      geo.setAttribute('floatParams', new THREE.BufferAttribute(params, 4));
      geo.setAttribute('floatPivot', new THREE.BufferAttribute(pivots, 3));
      for (const mat of [mesh.material].flat() as THREE.Material[]) {
        mat.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, { floatTime: this.time, floatOn: this.on });
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${common}`)
            .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${normal}`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`);
        };
        mat.customProgramCacheKey = () => 'craftside-float-2';
        mat.needsUpdate = true;
      }
    }

    // Flames follow the candle piece they sit on (the highest one in their column not above them).
    const candles = pieces.filter((p) => /candle/.test(([p.mesh.material].flat() as THREE.Material[])[0].name));
    for (const obj of flames) {
      const world = obj.getWorldPosition(new THREE.Vector3());
      const key = columnKey(world.x, world.z);
      let best: Piece | undefined;
      for (const p of candles) {
        if (columnKey(...xz(p.box.getCenter(center))) !== key || p.box.min.y > world.y) continue;
        if (!best || p.box.max.y > best.box.max.y) best = p;
      }
      if (!best?.rhythm) continue; // on a resting candle: still
      obj.parent?.updateWorldMatrix(true, false);
      const toParent = obj.parent ? obj.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
      this.flames.push({ obj, base: obj.position.clone(), world, rhythm: best.rhythm, toParent });
    }
  }

  /** Reduced motion: everything holds still. */
  setReducedMotion(reduced: boolean): void {
    this.on.value = reduced ? 0 : 1;
    if (reduced) for (const f of this.flames) f.obj.position.copy(f.base);
  }

  /** The shader's motion for one point (world space), for the flames. */
  private move(out: THREE.Vector3, world: THREE.Vector3, r: Rhythm): THREE.Vector3 {
    const F = ISLAND.float;
    const t = this.time.value;
    const s = t * r.speed;
    const dir = s * 0.3 + r.phase;
    this.axis.set(Math.cos(dir), 0, Math.sin(dir));
    this.q.setFromAxisAngle(this.axis, F.tilt * Math.sin(s * (TAU / F.tiltPeriod) + r.phase));
    this.qSpin.setFromAxisAngle(Floaters.UP, r.spin * t);
    this.q.multiply(this.qSpin); // spin first, then tilt
    const bob = F.bob * Math.sin(s * (TAU / F.period) + r.phase) + F.bob2 * Math.sin(s * (TAU / F.period) * 2.3 + r.phase * 1.7);
    const d = s * (TAU / F.driftPeriod);
    return out
      .copy(world)
      .sub(r.pivot)
      .applyQuaternion(this.q)
      .add(r.pivot)
      .add(this.v.set(F.drift * Math.sin(d + r.phase), bob, F.drift * Math.cos(d * 0.7 + r.phase * 1.3)));
  }

  update(dt: number): void {
    if (!this.on.value) return;
    this.time.value += dt;
    for (const f of this.flames) this.move(f.obj.position, f.world, f.rhythm).applyMatrix4(f.toParent);
  }
}

const xz = (v: THREE.Vector3) => [v.x, v.z] as const;
