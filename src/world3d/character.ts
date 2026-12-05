import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { ISLAND } from '../data/island';
import { standAt, type BlockGrid } from './blocks';

/** Held movement directions (keyboard and touch d-pad), relative to the camera. */
export interface MoveInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
}

type Anim = 'Idle' | 'Walk';

/** Character models export as "blend"; cut out instead (no sorting problems), crisp pixels, a little self-light. */
function fixMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    for (const mat of [obj.material].flat() as THREE.MeshStandardMaterial[]) {
      Object.assign(mat, { transparent: false, depthWrite: true, alphaTest: 0.5 });
      if (mat.map) {
        mat.emissive.set(0xffffff);
        mat.emissiveMap = mat.map;
        mat.emissiveIntensity = ISLAND.character.selfLight;
        mat.map.magFilter = THREE.NearestFilter;
        mat.map.minFilter = THREE.NearestMipmapNearestFilter;
        mat.map.needsUpdate = true;
      }
      mat.needsUpdate = true;
    }
    obj.castShadow = false;
  });
}

/**
 * The chosen character on the island: walks where the camera looks (W = away from the camera),
 * steps up single blocks, drops down any height, never walks off the island or through blocks.
 */
export class Character {
  readonly root: THREE.Object3D;
  /** Feet position used for movement; the model follows it (smoothed when climbing or dropping). */
  readonly position = new THREE.Vector3();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<Anim, THREE.AnimationAction>();
  private current: Anim | null = null;
  private facing = 0;
  private reduced = false;
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly move = new THREE.Vector3();
  private static readonly UP = new THREE.Vector3(0, 1, 0);

  constructor(
    gltf: GLTF,
    private readonly grid: BlockGrid,
    spawn: THREE.Vector3,
    facing: number,
  ) {
    this.root = gltf.scene;
    fixMaterials(this.root);
    this.mixer = new THREE.AnimationMixer(this.root);
    for (const clip of gltf.animations) {
      if (clip.name === 'Idle' || clip.name === 'Walk') this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
    const feet = grid.groundAt(spawn.x, spawn.z, spawn.y + 2) ?? spawn.y;
    this.position.set(spawn.x, feet, spawn.z);
    this.facing = facing;
    this.root.position.copy(this.position);
    this.root.rotation.y = facing;
    this.play('Idle');
  }

  get animation(): Anim | null {
    return this.current;
  }

  get missingAnimations(): Anim[] {
    return (['Idle', 'Walk'] as const).filter((a) => !this.actions.has(a));
  }

  /** Reduced motion: no idle sway (the pose holds still) and no smoothing of steps and turns. */
  setReducedMotion(reduced: boolean): void {
    this.reduced = reduced;
    const idle = this.actions.get('Idle');
    if (idle) idle.paused = reduced;
  }

  private play(name: Anim): void {
    if (this.current === name) return;
    const next = this.actions.get(name);
    const prev = this.current ? this.actions.get(this.current) : undefined;
    this.current = name;
    if (!next) return;
    next.reset().setLoop(THREE.LoopRepeat, Infinity).play();
    next.paused = name === 'Idle' && this.reduced;
    if (prev) prev.crossFadeTo(next, this.reduced ? 0 : ISLAND.character.crossFade, false);
  }

  update(dt: number, input: MoveInput, camera: THREE.Camera): void {
    const C = ISLAND.character;
    // Camera-relative directions on the ground plane.
    camera.getWorldDirection(this.forward).setY(0).normalize();
    this.right.crossVectors(this.forward, Character.UP);
    this.move.set(0, 0, 0);
    if (input.forward) this.move.add(this.forward);
    if (input.back) this.move.sub(this.forward);
    if (input.right) this.move.add(this.right);
    if (input.left) this.move.sub(this.right);

    const walking = this.move.lengthSq() > 0;
    if (walking) {
      this.move.normalize().multiplyScalar(C.speed * dt);
      // One axis at a time, so the character slides along walls instead of sticking.
      const { x, z } = this.position;
      const feetX = standAt(this.grid, C.body, x + this.move.x, z, this.position.y);
      if (feetX !== null) {
        this.position.x += this.move.x;
        this.position.y = feetX;
      }
      const feetZ = standAt(this.grid, C.body, this.position.x, z + this.move.z, this.position.y);
      if (feetZ !== null) {
        this.position.z += this.move.z;
        this.position.y = feetZ;
      }
      const target = Math.atan2(this.move.x, this.move.z); // the model faces +Z
      const turn = Math.atan2(Math.sin(target - this.facing), Math.cos(target - this.facing));
      this.facing += this.reduced ? turn : turn * Math.min(1, C.turnRate * dt);
    }
    this.play(walking ? 'Walk' : 'Idle');

    // The model follows the feet: instantly sideways, eased up and down (steps and drops).
    this.root.position.x = this.position.x;
    this.root.position.z = this.position.z;
    const dy = this.position.y - this.root.position.y;
    this.root.position.y += this.reduced ? dy : dy * Math.min(1, C.stepEase * dt);
    this.root.rotation.y = this.facing;
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}
