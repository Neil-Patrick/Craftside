import Phaser from 'phaser';
import { emit } from '../bridge';
import type { PortalDef, WorldDef } from '../data/world';
import { prefersReducedMotion } from '../motion';
import { Proximity } from './interactable';
import type { SoundName } from './sounds';
import { GLOW_TEXTURE, portalFrameKey, portalSwirlKey, SPARK_TEXTURE } from './textures';

const FRAME_RATE = 10; // swirl frames per second
/** Depths: glow behind the ground, swirl, then the frame over it; the player (depth 10) walks in front. */
const DEPTH = { glow: -1, swirl: 1, frame: 2, sparks: 3 };
const ENTER_FADE_MS = 700;
const RETURN_FADE_MS = 500;
const REDUCED_ENTER_MS = 300; // reduced motion: no fade, a short pause so the sound starts

type State = 'idle' | 'entering' | 'away';

/** The Nether portal (our own art): archway, animated swirl, glow and particles; walking in (or clicking it) leads away. */
export class Portal {
  readonly proximity: Proximity;
  private state: State = 'idle';
  private readonly swirl: Phaser.GameObjects.Sprite;
  private readonly animKey: string;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly topY: number;
  private readonly fade: { r: number; g: number; b: number };
  private glowTween?: Phaser.Tweens.Tween;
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
    const centerX = left + width / 2;
    const c = Phaser.Display.Color.HexStringToColor(color);
    this.fade = { r: c.red, g: c.green, b: c.blue };

    this.glow = scene.add
      .image(centerX, this.topY + height / 2, GLOW_TEXTURE)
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
        tint: [0xc08cff, 0x9a52ee, 0xead6ff], // the swirl's colors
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
        if (this.usable && pointer.event?.target === scene.game.canvas) this.enter();
      });

    this.proximity = new Proximity(scene, 'portal', centerX);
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
    if (this.proximity.update(playerX) && this.proximity.isNear) this.playSound('portal-ambient');
    this.proximity.prompt(this.proximity.isNear && this.state === 'idle', this.topY - 20);
  }

  /** Swirl, particles and glow pulse; still frame and no particles under reduced motion. */
  setMotion(reduced: boolean): void {
    this.glowTween?.remove();
    this.glow.setAlpha(0.5);
    if (reduced) {
      this.swirl.stop().setFrame(0);
      this.sparks.stop();
      return;
    }
    if (this.scene.anims.exists(this.animKey)) this.swirl.play(this.animKey);
    this.sparks.start();
    this.glowTween = this.scene.tweens.add({ targets: this.glow, alpha: 0.75, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  /** Into the portal: sound, purple fade, then the UI shows what is behind it. */
  enter(): void {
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
    };
  }
}
