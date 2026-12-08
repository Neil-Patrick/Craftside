import Phaser from 'phaser';
import { emit, type BridgeEvents } from '../bridge';
import { ISLAND_ENABLED } from '../device';
import type { InteractableId } from '../content/interactables';
import type { PortalDef, WorldDef } from '../data/world';
import { prefersReducedMotion } from '../motion';
import { Proximity } from './interactable';
import type { SoundName } from './sounds';
import { glowKey, portalBookKey, portalFrameKey, portalSwirlKey, SPARK_TEXTURE } from './textures';

const FRAME_RATE = 10; // swirl frames per second
/** Depths: glow behind the ground, swirl, then the frame over it, the book over that; the player (depth 10) walks in front. */
const DEPTH = { glow: -1, swirl: 1, frame: 2, sparks: 3, book: 4, shine: 5 };
/**
 * The enchanted book over the archway: its bottom `overlap` px down into the arch's top, bobbing `bob` px
 * lower and back (bobMs each way) while an additive copy pulses (shineMs each way, up to shineAlpha). Both
 * still under reduced motion. The HTML sign sits `signGap` px above the book's highest point.
 */
const BOOK = { overlap: 5, bob: 2, bobMs: 1800, shine: 0x8fb2ff, shineMs: 1500, shineAlpha: 0.45, signGap: 1 };
const ENTER_FADE_MS = 700;
const RETURN_FADE_MS = 500;
const REDUCED_ENTER_MS = 300; // reduced motion: no fade, a short pause so the sound starts
const DEFAULT_SPARKS = ['#c08cff', '#9a52ee', '#ead6ff']; // the swirl's colors

type State = 'idle' | 'entering' | 'away';

/**
 * A portal (our own art): archway, animated swirl, glow and particles; walking in (or clicking it) leads away.
 * One that is `soon` (the Brewing Guide) looks the same in other colors but never opens: using it only plays a soft sound.
 */
export class Portal {
  readonly proximity: Proximity;
  private state: State = 'idle';
  private readonly swirl: Phaser.GameObjects.Sprite;
  private readonly animKey: string;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly topY: number;
  /** World y of the "Press E" prompt's bottom edge: the middle of the opening. */
  private readonly promptY: number;
  private readonly fade: { r: number; g: number; b: number };
  private glowTween?: Phaser.Tweens.Tween;
  private readonly book?: { img: Phaser.GameObjects.Image; shine: Phaser.GameObjects.Image; y: number; tweens: Phaser.Tweens.Tween[] };
  /** World y just above the book (or the archway), where the HTML "Lapis and Lore" sign stands. */
  readonly signY: number;
  /** Half the archway's width, world px: it counts as on screen while any of it is in view. */
  private readonly halfWidth: number;
  /** The sign's anchor, reused; sent to the UI only when it changes. */
  readonly anchor: BridgeEvents['portal:anchor'];
  readonly soon: boolean;
  /** The way in that is under way (fade or pause), so it can be called off. */
  private entering?: { done: () => void; timer?: Phaser.Time.TimerEvent };

  constructor(
    private readonly scene: Phaser.Scene,
    world: WorldDef,
    def: PortalDef,
    color: string,
    private readonly playSound: (name: SoundName) => void,
  ) {
    const ts = world.tileSize;
    const left = def.col * ts;
    const width = def.width * ts;
    const height = def.height * ts;
    this.topY = def.row * ts;
    this.promptY = this.topY + height / 2;
    const centerX = left + width / 2;
    this.soon = !!def.soon;
    this.halfWidth = (width + 2 * ts) / 2;
    this.anchor = { id: def.id as InteractableId, visible: false, onScreen: false, x: 0, y: 0, viewWidth: 0, zoom: 1 };
    const c = Phaser.Display.Color.HexStringToColor(color);
    this.fade = { r: c.red, g: c.green, b: c.blue };

    this.glow = scene.add
      .image(centerX, this.topY + height / 2, glowKey(def.id, !!def.glow))
      .setDisplaySize(width * 3, height * 2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.5)
      .setDepth(DEPTH.glow);

    const swirlKey = portalSwirlKey(def.id);
    this.animKey = swirlKey;
    if (scene.textures.get(swirlKey).frameTotal > 2 && !scene.anims.exists(swirlKey)) {
      scene.anims.create({ key: swirlKey, frames: scene.anims.generateFrameNumbers(swirlKey), frameRate: FRAME_RATE, repeat: -1 });
    }
    this.swirl = scene.add.sprite(left, this.topY, swirlKey, 0).setOrigin(0, 0).setDepth(DEPTH.swirl);
    // The archway is one tile larger than the opening on every side.
    scene.add.image(left - ts, this.topY - ts, portalFrameKey(def.id)).setOrigin(0, 0).setDepth(DEPTH.frame);

    const bookKey = portalBookKey(def.id);
    if (def.book && scene.textures.exists(bookKey)) {
      const y = this.topY - ts + BOOK.overlap; // its bottom edge
      const img = scene.add.image(centerX, y, bookKey).setOrigin(0.5, 1).setDepth(DEPTH.book);
      const shine = scene.add
        .image(centerX, y, bookKey)
        .setOrigin(0.5, 1)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(BOOK.shine)
        .setAlpha(0)
        .setDepth(DEPTH.shine);
      this.book = { img, shine, y, tweens: [] };
      this.signY = y - img.height - BOOK.signGap;
    } else {
      this.signY = this.topY - ts - BOOK.signGap;
    }

    this.sparks = scene.add
      .particles(0, 0, SPARK_TEXTURE, {
        x: { min: left - 8, max: left + width + 8 },
        y: { min: this.topY, max: this.topY + height },
        speedY: { min: -14, max: -4 },
        speedX: { min: -6, max: 6 },
        lifespan: 1200,
        frequency: 160,
        maxAliveParticles: 12,
        alpha: { start: 0.9, end: 0 },
        tint: (def.sparks ?? DEFAULT_SPARKS).map((hex) => Phaser.Display.Color.HexStringToColor(hex).color),
        emitting: false,
      })
      .setDepth(DEPTH.sparks);

    // Clicking or tapping the portal enters it, like the prompt and the HUD button: only with a player, and
    // only a click on the game itself (Phaser also hears clicks on the HTML buttons above it, such as Play on
    // the title screen, which must never open the island).
    scene.add
      .zone(left - ts, this.topY - ts, width + 2 * ts, height + 2 * ts)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', (pointer: Phaser.Input.Pointer) => {
        if (this.usable && pointer.event?.target === scene.game.canvas) this.use();
      });

    this.proximity = new Proximity(scene, def.id as InteractableId, centerX);
  }

  get centerX(): number {
    return this.proximity.centerX;
  }

  /** Set by the scene: there is a player to walk in (none behind the title screen). */
  usable = false;

  get locksMovement(): boolean {
    return this.state !== 'idle';
  }

  update(playerX: number): void {
    if (this.proximity.update(playerX) && this.proximity.isNear && !this.soon) this.playSound('portal-ambient');
    // In the opening, clear of the book and the sign above the archway.
    this.proximity.prompt(this.proximity.isNear && this.state === 'idle', this.promptY);
  }

  /** Swirl, particles, glow pulse, the book's bob and shimmer; still frame, no particles, still book under reduced motion. */
  setMotion(reduced: boolean): void {
    this.glowTween?.remove();
    this.glow.setAlpha(0.5);
    this.setBookMotion(reduced);
    if (reduced) {
      this.swirl.stop().setFrame(0);
      this.sparks.stop();
      return;
    }
    if (this.scene.anims.exists(this.animKey)) this.swirl.play(this.animKey);
    this.sparks.start();
    this.glowTween = this.scene.tweens.add({ targets: this.glow, alpha: 0.75, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private setBookMotion(reduced: boolean): void {
    const book = this.book;
    if (!book) return;
    for (const t of book.tweens) t.remove();
    book.tweens.length = 0;
    book.img.y = book.y;
    book.shine.y = book.y;
    book.shine.setAlpha(0);
    if (reduced) return;
    const tweens = this.scene.tweens;
    book.tweens.push(
      tweens.add({ targets: [book.img, book.shine], y: book.y + BOOK.bob, duration: BOOK.bobMs, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }),
      tweens.add({ targets: book.shine, alpha: BOOK.shineAlpha, duration: BOOK.shineMs, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }),
    );
  }

  /**
   * E, the prompt, the sign or a click: in, or (a portal that is coming soon) a soft "not yet". Without the 3D
   * island (phones, tablets: src/device.ts) the portal opens the Enchanting Guide instead of going through.
   */
  use(): void {
    if (!this.soon && !ISLAND_ENABLED) {
      this.playSound('portal-trigger');
      emit('portal:guide');
      return;
    }
    if (!this.soon) {
      this.enter();
      return;
    }
    this.playSound('not-yet');
    emit('interact:denied', { id: this.anchor.id });
  }

  /**
   * Tells the UI where this portal's sign goes (CSS px over #game); only when it changed. `visible`: there is a
   * player and the camera is not gliding.
   */
  sendAnchor(visible: boolean): void {
    const cam = this.scene.cameras.main;
    const zoom = this.scene.scale.zoom;
    const x = Math.round((this.centerX - cam.worldView.x) * zoom);
    const y = Math.round((this.signY - cam.worldView.y) * zoom);
    const viewWidth = Math.round(cam.width * zoom);
    const reach = Math.round(this.halfWidth * zoom);
    const onScreen = x >= -reach && x <= viewWidth + reach;
    const a = this.anchor;
    if (a.x === x && a.y === y && a.visible === visible && a.onScreen === onScreen && a.viewWidth === viewWidth && a.zoom === zoom) return;
    a.x = x;
    a.y = y;
    a.visible = visible;
    a.onScreen = onScreen;
    a.viewWidth = viewWidth;
    a.zoom = zoom;
    emit('portal:anchor', a);
  }

  /** Into the portal: sound, purple fade, then the UI shows what is behind it. */
  private enter(): void {
    if (this.state !== 'idle') return;
    this.state = 'entering';
    this.proximity.prompt(false, this.topY);
    this.playSound('portal-trigger');
    const done = () => {
      this.entering = undefined;
      this.state = 'away';
      emit('portal:enter');
    };
    this.entering = { done };
    if (prefersReducedMotion()) {
      this.entering.timer = this.scene.time.delayedCall(REDUCED_ENTER_MS, done);
      return;
    }
    const cam = this.scene.cameras.main;
    cam.fadeOut(ENTER_FADE_MS, this.fade.r, this.fade.g, this.fade.b);
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, done);
  }

  /**
   * Back to waiting, with no fade left on the camera: a way in under way is called off (the player left for
   * the title screen), and one that went through is closed without a player to step out (Main Menu from the
   * island). No sound.
   */
  reset(): void {
    if (this.state === 'idle') return;
    const cam = this.scene.cameras.main;
    if (this.entering) {
      this.entering.timer?.remove();
      cam.off(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, this.entering.done);
      this.entering = undefined;
    }
    cam.resetFX();
    this.state = 'idle';
  }

  /** Back from the other side: the player stands in the portal; it waits until they step out. */
  returned(): void {
    if (this.state !== 'away') return;
    this.state = 'idle';
    this.proximity.disarm();
    this.playSound('portal-travel');
    const cam = this.scene.cameras.main;
    cam.resetFX();
    if (!prefersReducedMotion()) cam.fadeIn(RETURN_FADE_MS, this.fade.r, this.fade.g, this.fade.b);
  }

  debugState() {
    return {
      portalNear: this.proximity.isNear,
      portalState: this.state,
      portalAnimating: this.swirl.anims.isPlaying,
      portalFrame: Number(this.swirl.frame.name),
      portalSparks: this.sparks.emitting,
      /** The enchanted book over the archway: shown, its y (bottom edge), bobbing or shimmering. */
      portalBook: this.book
        ? { shown: this.book.img.visible, y: this.book.img.y, moving: this.book.tweens.some((t) => t.isPlaying()) }
        : null,
    };
  }
}
