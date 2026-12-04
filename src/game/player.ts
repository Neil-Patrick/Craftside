import type Phaser from 'phaser';
import { SPRITE, type CharacterDef } from '../data/characters';
import { prefersReducedMotion } from '../motion';

const SPEED = 64; // world px per second (4 tiles/s)

export class Player {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly idleKey: string;
  private readonly walkKey: string;
  private moved = false;

  constructor(
    scene: Phaser.Scene,
    character: CharacterDef,
    x: number,
    floorY: number,
    private readonly minX: number,
    private readonly maxX: number,
  ) {
    this.idleKey = `${character.id}-idle`;
    this.walkKey = `${character.id}-walk`;
    const anims = scene.anims;
    if (!anims.exists(this.idleKey)) {
      anims.create({
        key: this.idleKey,
        frames: anims.generateFrameNumbers(character.id, { frames: [...SPRITE.idleFrames] }),
        frameRate: 2,
        repeat: -1,
      });
      anims.create({
        key: this.walkKey,
        frames: anims.generateFrameNumbers(character.id, { frames: [...SPRITE.walkFrames] }),
        frameRate: 8,
        repeat: -1,
      });
    }
    // Origin at the feet so y is the floor line.
    this.sprite = scene.add.sprite(x, floorY, character.id, 0).setOrigin(0.5, 1).setDepth(10);
    this.idle();
  }

  /** dir: -1 left, 0 stop, 1 right */
  update(dir: number, deltaMs: number): void {
    if (dir === 0) {
      this.moved = false;
      this.idle();
      return;
    }
    const x = Math.min(this.maxX, Math.max(this.minX, this.sprite.x + dir * SPEED * (deltaMs / 1000)));
    this.moved = x !== this.sprite.x;
    this.sprite.x = x;
    this.sprite.setFlipX(dir < 0);
    if (this.sprite.anims.currentAnim?.key !== this.walkKey || !this.sprite.anims.isPlaying) {
      this.sprite.play(this.walkKey);
    }
  }

  /** True if the last update moved the player (false when stopped or pushing against a wall). */
  get isWalking(): boolean {
    return this.moved;
  }

  private idle(): void {
    // Breathing bob is decorative: skip it when reduced motion is requested.
    if (prefersReducedMotion()) {
      if (this.sprite.anims.isPlaying || this.sprite.frame.name !== '0') this.sprite.stop().setFrame(0);
      return;
    }
    if (this.sprite.anims.currentAnim?.key !== this.idleKey) this.sprite.play(this.idleKey);
  }
}
