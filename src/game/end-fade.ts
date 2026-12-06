import type Phaser from 'phaser';
import { worldSize, type WorldDef } from '../data/world';
import { canvasTexture, ditherAt } from './textures';

const FADE_TEXTURE = 'end-fade';
/** Alpha steps across the fade (dithered between, like the sky). */
const LEVELS = 8;
const BLACK = 0x000000;

/**
 * The world ends in black (world.json endFade): over its last tiles a dithered fade from clear to black, in
 * front of everything, and solid black past the end so no view ever shows sky or hills beyond it. The player
 * can walk `walkable` tiles into the fade (walkLimitX).
 */
export class EndFade {
  readonly startX: number;
  readonly walkLimitX: number;
  private readonly fade: Phaser.GameObjects.TileSprite;
  private readonly beyond: Phaser.GameObjects.Rectangle;
  private readonly fadeWidth: number;

  constructor(scene: Phaser.Scene, world: WorldDef, depth: number) {
    const ts = world.tileSize;
    const { width } = worldSize(world);
    this.fadeWidth = world.endFade.tiles * ts;
    this.startX = width - this.fadeWidth;
    this.walkLimitX = this.startX + world.endFade.walkable * ts;

    // One dither tile tall, repeated down; the last tile is solid black.
    const tex = canvasTexture(scene, FADE_TEXTURE, this.fadeWidth, 4);
    const ramp = Math.max(1, this.fadeWidth - ts);
    const ctx = tex.context;
    ctx.fillStyle = '#000';
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < this.fadeWidth; x++) {
        const s = Math.min(1, (x + 0.5) / ramp);
        const level = Math.min(LEVELS, Math.floor(s * LEVELS + ditherAt(x, y))) / LEVELS;
        if (level <= 0) continue;
        ctx.globalAlpha = level;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
    tex.refresh();

    this.fade = scene.add.tileSprite(this.startX, 0, this.fadeWidth, 1, FADE_TEXTURE).setOrigin(0, 0).setDepth(depth);
    this.beyond = scene.add.rectangle(width, 0, 1, 1, BLACK).setOrigin(0, 0).setDepth(depth);
  }

  /** Covers the camera's bounds from top to bottom, and a view's width past the end. */
  fit(top: number, bottom: number, viewWidth: number): void {
    const h = Math.max(1, bottom - top);
    this.fade.y = top;
    this.fade.setSize(this.fadeWidth, h);
    this.fade.tilePositionY = top;
    this.beyond.y = top;
    this.beyond.setSize(viewWidth, h);
  }
}
