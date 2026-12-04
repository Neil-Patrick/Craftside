import Phaser from 'phaser';
import { emit } from '../bridge';
import type { PropDef, RoomDef } from '../data/room';
import { prefersReducedMotion } from '../motion';
import type { SoundName } from './sounds';
import { BOOK_FRAME, BOOK_TEXTURE, GLOW_TEXTURE, GLYPH_TEXTURE } from './textures';

const NEAR_DISTANCE = 24; // px from the table's center: "Press E" range
const WALK_AWAY_DISTANCE = 48; // px: walking beyond this closes the guide
const OPEN_DELAY_MS = 900; // book + glyphs, then the panel
const GLYPHS_PER_TICK = 2;
const GLYPH_TICK_MS = 50;

type State = 'idle' | 'opening' | 'open';

/**
 * The enchanting table's in-world behavior: proximity glow and prompt, the floating book,
 * glyph particles from the bookshelves, and the hand-off to the HTML guide panel.
 */
export class EnchantingTable {
  private state: State = 'idle';
  private near = false;
  private closeRequested = false;
  private cameraMoved = false;
  private glyphsEmitted = 0;
  private lastPrompt = '';

  private readonly centerX: number;
  private readonly topY: number;
  private readonly book: Phaser.GameObjects.Sprite;
  private readonly bookRestY: number;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly glyphs: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly shelves: Phaser.Geom.Rectangle[];
  private glowTween?: Phaser.Tweens.Tween;
  private bobTween?: Phaser.Tweens.Tween;

  constructor(
    private readonly scene: Phaser.Scene,
    room: RoomDef,
    prop: PropDef,
    glyphFrames: string[],
    private readonly followPlayer: () => void,
    private readonly playSound: (name: SoundName) => void,
  ) {
    const ts = room.tileSize;
    this.centerX = prop.col * ts + ts / 2;
    this.topY = room.floorRow * ts - 12; // the table block is 12px tall

    this.glow = scene.add.image(this.centerX, this.topY + 2, GLOW_TEXTURE).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setDepth(4);

    const anims = scene.anims;
    if (!anims.exists('book-open')) {
      anims.create({ key: 'book-open', frames: anims.generateFrameNumbers(BOOK_TEXTURE, { frames: [0, 1, 2] }), frameRate: 12 });
      anims.create({ key: 'book-close', frames: anims.generateFrameNumbers(BOOK_TEXTURE, { frames: [2, 1, 0] }), frameRate: 12 });
    }
    this.bookRestY = this.topY - 3;
    this.book = scene.add.sprite(this.centerX, this.bookRestY, BOOK_TEXTURE, BOOK_FRAME.closed).setOrigin(0.5, 1).setDepth(6);

    // Every bookshelf tile in the room is a glyph source.
    this.shelves = [];
    room.tiles.forEach((line, row) =>
      [...line].forEach((ch, col) => {
        if (room.legend[ch] === 'bookshelf') this.shelves.push(new Phaser.Geom.Rectangle(col * ts, row * ts, ts, ts));
      }),
    );

    this.glyphs = scene.add
      .particles(0, 0, GLYPH_TEXTURE, {
        frame: glyphFrames,
        lifespan: 700,
        moveToX: this.centerX,
        moveToY: this.topY - 4,
        alpha: { start: 0.2, end: 1 },
        scale: { start: 1, end: 0.5 },
        emitting: false,
      })
      .setDepth(7);
  }

  /** Called every frame by the scene. */
  update(playerX: number, moving: boolean): void {
    const distance = Math.abs(playerX - this.centerX);
    const near = distance <= NEAR_DISTANCE;
    if (near !== this.near) {
      this.near = near;
      emit('table:near', { near });
      this.refreshEffects();
    }
    if (this.state === 'open' && moving && distance > WALK_AWAY_DISTANCE && !this.closeRequested) {
      this.closeRequested = true;
      emit('panel:request-close');
    }
    this.updatePrompt();
  }

  get isNear(): boolean {
    return this.near;
  }

  /** While the book opens, the player stands still. */
  get locksMovement(): boolean {
    return this.state === 'opening';
  }

  /** Starts the opening sequence. Works from anywhere (keyboard button): the camera visits the table. */
  interact(): void {
    if (this.state !== 'idle') return;
    this.state = 'opening';
    this.closeRequested = false;
    const reduced = prefersReducedMotion();

    if (!this.near) {
      const cam = this.scene.cameras.main;
      cam.stopFollow();
      cam.pan(this.centerX, cam.midPoint.y, reduced ? 0 : 400, 'Sine.easeInOut');
      this.cameraMoved = true;
    }
    this.refreshEffects();
    // Sound is not motion: it plays with reduced motion too (the HUD button mutes it).
    this.playSound('enchant');
    this.playSound('book-open');

    if (reduced) {
      this.book.setFrame(BOOK_FRAME.open);
      this.finishOpening();
      return;
    }
    this.book.play('book-open');
    this.scene.time.addEvent({
      delay: GLYPH_TICK_MS,
      repeat: Math.floor((OPEN_DELAY_MS - 300) / GLYPH_TICK_MS),
      callback: () => this.emitGlyphs(),
    });
    this.scene.time.delayedCall(OPEN_DELAY_MS, () => this.finishOpening());
  }

  /** The guide panel closed (Esc, close button, or walking away). */
  closed(): void {
    if (this.state === 'idle') return;
    this.state = 'idle';
    this.playSound('book-close');
    if (prefersReducedMotion()) this.book.setFrame(BOOK_FRAME.closed);
    else this.book.play('book-close');
    if (this.cameraMoved) {
      this.cameraMoved = false;
      this.followPlayer();
    }
    this.refreshEffects();
  }

  debugState() {
    return {
      near: this.near,
      tableState: this.state,
      bookFrame: Number(this.book.frame.name),
      glyphsEmitted: this.glyphsEmitted,
      glowAlpha: Math.round(this.glow.alpha * 100) / 100,
      glowPulsing: !!this.glowTween?.isPlaying(),
    };
  }

  private finishOpening(): void {
    if (this.state !== 'opening') return;
    this.state = 'open';
    emit('panel:open');
  }

  private emitGlyphs(): void {
    for (let i = 0; i < GLYPHS_PER_TICK && this.shelves.length; i++) {
      const shelf = Phaser.Utils.Array.GetRandom(this.shelves);
      const point = shelf.getRandomPoint();
      this.glyphs.emitParticleAt(point.x, point.y, 1);
      this.glyphsEmitted++;
    }
  }

  /** Glow and book bob while the player is near or the guide is open. */
  private refreshEffects(): void {
    const active = this.near || this.state !== 'idle';
    const reduced = prefersReducedMotion();

    this.glowTween?.remove();
    this.glowTween = undefined;
    this.bobTween?.remove();
    this.bobTween = undefined;
    this.book.y = this.bookRestY;

    if (!active) {
      this.glow.setAlpha(0);
      return;
    }
    if (reduced) {
      this.glow.setAlpha(0.6);
      return;
    }
    this.glow.setAlpha(0.35);
    this.glowTween = this.scene.tweens.add({
      targets: this.glow,
      alpha: 0.85,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.bobTween = this.scene.tweens.add({
      targets: this.book,
      y: this.bookRestY - 2,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /** Positions the HTML "Press E" prompt above the book, in CSS px. */
  private updatePrompt(): void {
    const visible = this.near && this.state === 'idle';
    const cam = this.scene.cameras.main;
    const zoom = this.scene.scale.zoom;
    const x = Math.round((this.centerX - cam.worldView.x) * zoom);
    const y = Math.round((this.bookRestY - BOOK_FRAME.height - 4 - cam.worldView.y) * zoom);
    const key = visible ? `${x},${y}` : 'hidden';
    if (key === this.lastPrompt) return;
    this.lastPrompt = key;
    emit('table:prompt', { visible, x, y });
  }
}
