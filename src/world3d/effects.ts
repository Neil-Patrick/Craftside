import * as THREE from 'three';
import { ISLAND } from '../data/island';

/** A soft-edged 8x8 dot for particles (drawn once, no image file). */
function dotTexture(): THREE.Texture {
  const size = 8;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - 3.5, y - 3.5) / 4;
      const i = (y * size + x) * 4;
      data.fill(255, i, i + 3);
      data[i + 3] = Math.round(255 * Math.max(0, 1 - d * d));
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

interface ParticleDef {
  count: number;
  color: string;
  size: number;
  life: number;
  rise: number;
}

/**
 * Particles that rise slowly from random spawn points and fade. One Points object; additive blending,
 * so fading = darkening the vertex color. No allocation per frame.
 */
class Drift {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly age: Float32Array;
  private readonly base: THREE.Color;

  constructor(
    private readonly def: ParticleDef,
    private readonly spawn: (out: THREE.Vector3) => void,
    texture: THREE.Texture,
  ) {
    this.pos = new Float32Array(def.count * 3);
    this.col = new Float32Array(def.count * 3);
    this.age = new Float32Array(def.count);
    this.base = new THREE.Color(def.color);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      size: def.size,
      map: texture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    const p = new THREE.Vector3();
    for (let i = 0; i < def.count; i++) {
      this.respawn(i, p);
      this.age[i] = Math.random() * def.life; // stagger
    }
  }

  private respawn(i: number, p: THREE.Vector3): void {
    this.spawn(p);
    this.pos[i * 3] = p.x;
    this.pos[i * 3 + 1] = p.y;
    this.pos[i * 3 + 2] = p.z;
    this.age[i] = 0;
  }

  update(dt: number, tmp: THREE.Vector3): void {
    const { life, rise, count } = this.def;
    for (let i = 0; i < count; i++) {
      this.age[i] += dt;
      if (this.age[i] >= life) this.respawn(i, tmp);
      const t = this.age[i] / life;
      this.pos[i * 3 + 1] += rise * dt;
      const fade = Math.sin(Math.PI * t); // in and out
      this.col[i * 3] = this.base.r * fade;
      this.col[i * 3 + 1] = this.base.g * fade;
      this.col[i * 3 + 2] = this.base.b * fade;
    }
    const geo = this.points.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }
}

interface Billboard {
  obj: THREE.Object3D;
  parentInverse: THREE.Quaternion;
  /** Exported position (glyphs return here under reduced motion). */
  base: THREE.Vector3;
  baseScale: number;
  phase: number;
}

/**
 * Rune flight, as at a Minecraft enchanting table: while the book is open, each rune starts at a bookshelf,
 * flies to the book on a gentle arc (speeding up), shrinks away into it, and starts again from another shelf.
 * When the book closes, runes in the air finish their trip and no new ones start. Typed arrays, no
 * allocation per frame.
 */
class GlyphFlight {
  private readonly start: Float32Array;
  /** Seconds into the current flight; negative = waiting to launch; NaN = resting (hidden). */
  private readonly age: Float32Array;
  private readonly duration: Float32Array;
  /** Runes in the air right now. */
  flying = 0;

  constructor(
    private readonly glyphs: Billboard[],
    private readonly shelves: THREE.Vector3[],
    private readonly book: THREE.Vector3,
  ) {
    const n = glyphs.length;
    this.start = new Float32Array(n * 3);
    this.age = new Float32Array(n).fill(NaN);
    this.duration = new Float32Array(n);
    for (const g of glyphs) g.obj.visible = false; // the book starts closed
  }

  private launch(i: number, delay: number): void {
    const F = ISLAND.glyphFlight;
    const shelf = this.shelves[Math.floor(Math.random() * this.shelves.length)];
    this.start[i * 3] = shelf.x + (Math.random() - 0.5) * 0.6;
    this.start[i * 3 + 1] = shelf.y + 0.2 + Math.random() * 0.4;
    this.start[i * 3 + 2] = shelf.z + (Math.random() - 0.5) * 0.6;
    this.age[i] = -delay;
    this.duration[i] = THREE.MathUtils.lerp(F.minDuration, F.maxDuration, Math.random());
  }

  update(dt: number, active: boolean): void {
    const F = ISLAND.glyphFlight;
    const { book } = this;
    this.flying = 0;
    for (let i = 0; i < this.glyphs.length; i++) {
      const g = this.glyphs[i];
      if (Number.isNaN(this.age[i])) {
        // Resting: hidden; starts again (staggered, so the stream builds up) once the book is open.
        if (!active) {
          g.obj.visible = false;
          continue;
        }
        this.launch(i, Math.random() * F.maxDuration);
      }
      this.age[i] += dt;
      if (this.age[i] < 0 && !active) this.age[i] = NaN; // closed before it left the shelf
      if (this.age[i] >= this.duration[i]) {
        if (active) this.launch(i, 0);
        else this.age[i] = NaN; // into the book; rests until it opens again
      }
      const visible = this.age[i] >= 0;
      g.obj.visible = visible;
      if (!visible) continue;
      this.flying++;
      const t = this.age[i] / this.duration[i];
      const e = t * t; // speeds up toward the book
      const sx = this.start[i * 3];
      const sy = this.start[i * 3 + 1];
      const sz = this.start[i * 3 + 2];
      g.obj.position.set(sx + (book.x - sx) * e, sy + (book.y - sy) * e + Math.sin(Math.PI * t) * F.arc, sz + (book.z - sz) * e);
      const grow = Math.min(1, t / F.grow);
      const shrink = 1 - THREE.MathUtils.smoothstep(t, F.shrinkFrom, 1);
      g.obj.scale.setScalar(Math.max(1e-3, g.baseScale * grow * shrink));
    }
  }

  /** Reduced motion: every rune rests, visible, at its exported place. */
  rest(): void {
    this.age.fill(NaN);
    this.flying = 0;
  }

  /** Back from reduced motion: hidden until the book opens. */
  hide(): void {
    for (const g of this.glyphs) g.obj.visible = false;
  }
}

/** Glyphs and flames face the camera; glyphs fly from the shelves into the book, flames flicker; the portal swirls; particles drift. */
export class Effects {
  private readonly glyphs: Billboard[];
  private readonly flight?: GlyphFlight;
  private readonly flames: Billboard[];
  private readonly portalTextures: THREE.Texture[] = [];
  private readonly drifts: Drift[] = [];
  private readonly dot = dotTexture();
  private readonly tmp = new THREE.Vector3();
  private time = 0;
  private reduced = false;

  constructor(
    scene: THREE.Scene,
    glyphs: THREE.Object3D[],
    flames: THREE.Object3D[],
    portal: THREE.Mesh | undefined,
    amethyst: THREE.Vector3[],
    flight: { shelves: THREE.Vector3[]; book?: THREE.Vector3 },
  ) {
    const billboard = (obj: THREE.Object3D, i: number): Billboard => {
      const parentInverse = new THREE.Quaternion();
      obj.parent?.getWorldQuaternion(parentInverse);
      return { obj, parentInverse: parentInverse.invert(), base: obj.position.clone(), baseScale: obj.scale.x, phase: i * 1.7 };
    };
    this.glyphs = glyphs.map(billboard);
    this.flames = flames.map(billboard);
    if (flight.book && flight.shelves.length) this.flight = new GlyphFlight(this.glyphs, flight.shelves, flight.book);

    const P = ISLAND.particles;
    if (portal) {
      const mat = portal.material as THREE.MeshStandardMaterial;
      for (const tex of [mat.map, mat.emissiveMap]) if (tex) this.portalTextures.push(tex);
      const box = new THREE.Box3().setFromObject(portal);
      this.drifts.push(
        new Drift(P.portal, (out) => {
          out.set(
            THREE.MathUtils.lerp(box.min.x - 0.3, box.max.x + 0.3, Math.random()),
            THREE.MathUtils.lerp(box.min.y, box.max.y, Math.random()),
            THREE.MathUtils.lerp(box.min.z - 0.5, box.max.z + 0.5, Math.random()),
          );
        }, this.dot),
      );
    }
    if (amethyst.length) {
      this.drifts.push(
        new Drift(P.sparkles, (out) => {
          const a = amethyst[Math.floor(Math.random() * amethyst.length)];
          out.set(a.x + Math.random() - 0.5, a.y + Math.random() * 0.5, a.z + Math.random() - 0.5);
        }, this.dot),
      );
    }
    for (const d of this.drifts) scene.add(d.points);
  }

  /** Reduced motion: no particles, rune flight, flicker or swirl (runes rest at their exported places, the portal holds its first frame). */
  setReducedMotion(reduced: boolean): void {
    this.reduced = reduced;
    for (const d of this.drifts) d.points.visible = !reduced;
    for (const b of this.glyphs) {
      b.obj.position.copy(b.base);
      b.obj.visible = true;
    }
    for (const b of [...this.glyphs, ...this.flames]) b.obj.scale.setScalar(b.baseScale);
    if (reduced) this.flight?.rest();
    else this.flight?.hide();
    if (reduced) for (const t of this.portalTextures) t.offset.y = 0;
  }

  /** `bookOpen`: runes fly to the book only while it is open. */
  update(dt: number, camera: THREE.Camera, bookOpen: boolean): void {
    // Billboards always, so glyphs and flames never show their thin edge.
    for (const b of this.glyphs) b.obj.quaternion.multiplyQuaternions(b.parentInverse, camera.quaternion);
    for (const b of this.flames) b.obj.quaternion.multiplyQuaternions(b.parentInverse, camera.quaternion);
    if (this.reduced) return;

    this.time += dt;
    const t = this.time;
    this.flight?.update(dt, bookOpen);
    for (const b of this.flames) {
      const flicker = 1 + 0.08 * Math.sin(t * 13 + b.phase) + 0.05 * Math.sin(t * 29 + b.phase * 2);
      b.obj.scale.setScalar(b.baseScale * flicker);
    }
    const { portalFrames, portalFps } = ISLAND;
    const frame = Math.floor(t * portalFps) % portalFrames;
    for (const tex of this.portalTextures) tex.offset.y = frame / portalFrames;
    for (const d of this.drifts) d.update(dt, this.tmp);
  }

  /** Runes in the air (0 while the book is closed or under reduced motion). */
  get glyphsFlying(): number {
    return this.reduced ? 0 : (this.flight?.flying ?? 0);
  }

  get particleCount(): number {
    return this.reduced ? 0 : this.drifts.reduce((n, d) => n + d.points.geometry.attributes.position.count, 0);
  }

  dispose(): void {
    this.dot.dispose();
    for (const d of this.drifts) {
      d.points.geometry.dispose();
      (d.points.material as THREE.Material).dispose();
    }
  }
}
