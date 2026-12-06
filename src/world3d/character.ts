import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { ISLAND } from '../data/island';
import { fits, groundUnder, type BlockGrid } from './blocks';

/** Held movement directions (keyboard and touch d-pad), relative to the camera, and jump (held: keeps hopping). */
export interface MoveInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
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
    obj.castShadow = true; // under the moon (when the renderer has shadows on)
    obj.receiveShadow = true;
  });
}

/**
 * The chosen character on the island: walks where the camera looks (W = away from the camera), walks up
 * stairs and slabs (half blocks), jumps onto full blocks, falls with gravity, never walks off the island
 * or through blocks.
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
  private velocityY = 0;
  private grounded = true;
  /** Highest point of the current jump or fall. */
  private airTop = 0;
  /** Blocks dropped in a landing this frame (0 when none): for the landing sound. */
  landing = 0;
  /** Walking on the ground this frame: for footsteps. */
  stepping = false;
  /** Sprinting and moving this frame: for footsteps and the e2e state. */
  sprinting = false;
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
    this.landing = 0;
    this.sprinting = walking && input.sprint;
    const pace = this.sprinting ? C.sprintFactor : 1;
    const walk = this.actions.get('Walk');
    if (walk) walk.timeScale = pace;
    if (walking) {
      this.move.normalize().multiplyScalar(C.speed * pace * dt);
      // One axis at a time, so the character slides along walls instead of sticking.
      this.stepTo(this.position.x + this.move.x, this.position.z);
      this.stepTo(this.position.x, this.position.z + this.move.z);
      const target = Math.atan2(this.move.x, this.move.z); // the model faces +Z
      const turn = Math.atan2(Math.sin(target - this.facing), Math.cos(target - this.facing));
      this.facing += this.reduced ? turn : turn * Math.min(1, C.turnRate * dt);
    }
    this.fall(dt, input.jump);
    this.stepping = walking && this.grounded;
    this.play(walking ? 'Walk' : 'Idle');

    // The model follows the feet: instantly sideways and in the air, eased up stairs.
    this.root.position.x = this.position.x;
    this.root.position.z = this.position.z;
    const dy = this.position.y - this.root.position.y;
    this.root.position.y += this.reduced || !this.grounded || dy < 0 ? dy : dy * Math.min(1, C.stepEase * dt);
    this.root.rotation.y = this.facing;
    this.mixer.update(dt);
  }

  /** Moves sideways to (x, z) if the body fits there: onto ground at most stepUp higher when standing. */
  private stepTo(x: number, z: number): void {
    const { body } = ISLAND.character;
    const feet = this.position.y;
    const ground = groundUnder(this.grid, body, x, z, feet + (this.grounded ? body.stepUp : 0));
    if (ground === null) return; // a corner over the void: stay on the island
    const stand = this.grounded ? Math.max(ground, feet) : feet;
    if (!fits(this.grid, body, x, z, stand)) return; // wall, too high a ledge, or a low ceiling
    this.position.x = x;
    this.position.z = z;
    if (this.grounded) this.position.y = stand; // up stairs; walking off a ledge starts a fall below
  }

  /** Jump (when standing), gravity, landing and ceilings. */
  private fall(dt: number, jump: boolean): void {
    const C = ISLAND.character;
    const { x, z } = this.position;
    // Search from a little above the feet: in the air the body may graze a ledge by fits()' 0.01 tolerance.
    const ground = groundUnder(this.grid, C.body, x, z, this.position.y + 0.05) ?? this.position.y;
    if (this.grounded && ground < this.position.y - 1e-3) this.takeOff(); // walked off a ledge
    if (this.grounded && jump) {
      this.takeOff();
      this.velocityY = C.jumpSpeed;
    }
    if (this.grounded) return;
    // Exact for constant gravity, so the jump is just as high at any frame rate.
    const next = this.position.y + this.velocityY * dt - 0.5 * C.gravity * dt * dt;
    this.velocityY -= C.gravity * dt;
    if (next > this.position.y && !fits(this.grid, C.body, x, z, next)) {
      this.velocityY = 0; // head against a ceiling
      return;
    }
    if (next <= ground) {
      this.position.y = ground;
      this.velocityY = 0;
      this.grounded = true;
      this.landing = Math.max(1e-3, this.airTop - ground);
    } else {
      this.position.y = next;
      this.airTop = Math.max(this.airTop, next);
    }
  }

  private takeOff(): void {
    this.grounded = false;
    this.airTop = this.position.y;
  }

  /** Puts the character's feet at a place (automated tests only), standing on whatever is below. */
  place(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
    this.root.position.copy(this.position);
    this.velocityY = 0;
    this.takeOff(); // lands on the first surface below
  }

  get airborne(): boolean {
    return !this.grounded;
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}
