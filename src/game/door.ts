import Phaser from 'phaser';
import { emit } from '../bridge';
import type { PropDef, RoomDef } from '../data/room';
import { prefersReducedMotion } from '../motion';
import { Proximity } from './interactable';
import type { Player } from './player';
import type { SoundName } from './sounds';
import { DOOR_FRAME, PROP_TEXTURE } from './textures';

const CLOSE_DELAY_MS = 400; // entering: the player appears in the open doorway, then the door shuts
const STEP_IN_MS = 350; // leaving: the player steps into the doorway and fades
const FADE_MS = 300; // then the screen fades out
const REDUCED_LEAVE_MS = 300; // reduced motion: no movement, a short pause so the door sound is heard

type State = 'entering' | 'idle' | 'leaving';

/** The room's door: the player enters through it and leaves through it (back to character select). */
export class Door {
  readonly proximity: Proximity;
  private state: State = 'entering';
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly topY: number;

  constructor(
    private readonly scene: Phaser.Scene,
    room: RoomDef,
    prop: PropDef,
    private readonly player: Player,
    private readonly playSound: (name: SoundName) => void,
  ) {
    const ts = room.tileSize;
    const floorY = room.floorRow * ts;
    this.sprite = scene.add.sprite(prop.col * ts, floorY, PROP_TEXTURE.door, DOOR_FRAME.open).setOrigin(0, 1).setDepth(5);
    this.topY = floorY - this.sprite.height;
    // The player starts here: the door becomes usable once they have walked away from it.
    this.proximity = new Proximity(scene, 'door', prop.col * ts + ts / 2, false);

    scene.time.delayedCall(CLOSE_DELAY_MS, () => {
      if (this.state !== 'entering') return;
      this.state = 'idle';
      this.sprite.setFrame(DOOR_FRAME.closed);
      this.playSound('door-close');
    });
  }

  get centerX(): number {
    return this.proximity.centerX;
  }

  get locksMovement(): boolean {
    return this.state === 'leaving';
  }

  update(playerX: number): void {
    this.proximity.update(playerX);
    this.proximity.prompt(this.proximity.isNear && this.state === 'idle', this.topY - 4);
  }

  /** Opens the door and takes the player out. Works from anywhere (HUD button): the camera visits the door. */
  leave(): void {
    if (this.state === 'leaving') return;
    this.state = 'leaving';
    this.proximity.prompt(false, this.topY);
    this.sprite.setFrame(DOOR_FRAME.open);
    this.playSound('door-open');

    if (prefersReducedMotion()) {
      this.player.sprite.setVisible(false);
      this.scene.time.delayedCall(REDUCED_LEAVE_MS, () => emit('room:leave'));
      return;
    }
    const cam = this.scene.cameras.main;
    const near = this.proximity.isNear;
    if (!near) {
      cam.stopFollow();
      cam.pan(this.centerX, cam.midPoint.y, 400, 'Sine.easeInOut');
    }
    // Beside the door the player steps into the doorway; from elsewhere (HUD button) they just fade.
    this.scene.tweens.add({
      targets: this.player.sprite,
      x: near ? this.centerX : this.player.sprite.x,
      alpha: 0,
      duration: STEP_IN_MS,
      ease: 'Sine.easeIn',
      onComplete: () => {
        cam.fadeOut(FADE_MS, 0, 0, 0);
        cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => emit('room:leave'));
      },
    });
  }

  debugState() {
    return {
      doorFrame: Number(this.sprite.frame.name),
      doorX: this.centerX,
      doorNear: this.proximity.isNear,
      exiting: this.state === 'leaving',
    };
  }
}
