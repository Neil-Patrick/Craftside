import * as THREE from 'three';
import { ISLAND } from '../data/island';

interface Half {
  obj: THREE.Object3D;
  open: THREE.Quaternion;
  closed: THREE.Quaternion;
}

const SPINE = new THREE.Vector3(0, 0, 1); // the halves hinge on the book's local z axis (export: x 0..0.375 from it)
const PAGE = new THREE.Vector3(1, 0, 0); // a half's page direction, away from the spine

/**
 * The enchanting book, like Minecraft's: closed while nobody is near; when the character comes within
 * openDistance it opens and turns to face them; it floats gently. The export holds it open (two halves
 * and a spine under FX_Book); the closed pose is the open one turned about the spine until the halves meet.
 */
export class Book {
  /** Turns around world Y (the export's tilt toward the reader stays on the book inside). */
  private readonly pivot = new THREE.Group();
  private readonly halves: Half[] = [];
  private readonly baseY: number;
  /** The book's reading direction (yaw) in the export, so the pivot can turn it toward the character. */
  private readonly baseFacing: number;
  private yaw = 0;
  private time = 0;
  private reduced = false;
  openness = 0;
  near = false;
  private readonly toCharacter = new THREE.Vector3();

  constructor(book: THREE.Object3D) {
    const parent = book.parent!;
    book.updateWorldMatrix(true, false);
    this.pivot.position.copy(book.getWorldPosition(new THREE.Vector3()));
    parent.add(this.pivot);
    this.pivot.updateMatrixWorld(true);
    this.pivot.attach(book); // keeps its world pose
    this.baseY = this.pivot.position.y;

    // The open pages tilt toward the reader: the horizontal part of the book's up vector points at them.
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(book.getWorldQuaternion(new THREE.Quaternion()));
    this.baseFacing = Math.atan2(up.x, up.z);

    const dir = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const { closedGap } = ISLAND.book;
    for (const obj of book.children) {
      if (!/BookHalf/.test(obj.name)) continue;
      // Where this half's pages point (in the book's frame), then turn it about the spine to straight up,
      // leaving a small gap so the two covers do not overlap.
      dir.copy(PAGE).multiply(obj.scale).applyQuaternion(obj.quaternion);
      const angle = Math.atan2(dir.y, dir.x);
      const side = Math.sign(Math.cos(angle)) || 1; // right half (+x) or left half (-x)
      const target = Math.PI / 2 - (side * closedGap) / 2;
      turn.setFromAxisAngle(SPINE, Math.atan2(Math.sin(target - angle), Math.cos(target - angle)));
      this.halves.push({ obj, open: obj.quaternion.clone(), closed: turn.clone().multiply(obj.quaternion) });
    }
    this.apply();
  }

  get missingHalves(): boolean {
    return this.halves.length < 2;
  }

  setReducedMotion(reduced: boolean): void {
    this.reduced = reduced;
    this.pivot.position.y = this.baseY;
  }

  /** Opens toward and faces a character near the book; closes when they leave. */
  update(dt: number, character: THREE.Vector3): void {
    const B = ISLAND.book;
    this.toCharacter.copy(character).sub(this.pivot.position);
    this.near = this.toCharacter.length() <= B.openDistance;

    const goal = this.near ? 1 : 0;
    this.openness = this.reduced ? goal : THREE.MathUtils.clamp(this.openness + Math.sign(goal - this.openness) * B.openSpeed * dt, 0, 1);
    if (this.near) {
      const target = Math.atan2(this.toCharacter.x, this.toCharacter.z) - this.baseFacing;
      const delta = Math.atan2(Math.sin(target - this.yaw), Math.cos(target - this.yaw));
      this.yaw += this.reduced ? delta : delta * Math.min(1, B.turnRate * dt);
    }
    if (!this.reduced) {
      this.time += dt;
      this.pivot.position.y = this.baseY + Math.sin(this.time * B.bob.speed) * B.bob.height;
    }
    this.apply();
  }

  private apply(): void {
    this.pivot.rotation.y = this.yaw;
    const t = THREE.MathUtils.smootherstep(this.openness, 0, 1);
    for (const h of this.halves) h.obj.quaternion.slerpQuaternions(h.closed, h.open, t);
  }
}
