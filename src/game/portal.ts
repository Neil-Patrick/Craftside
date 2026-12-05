import Phaser from 'phaser';
import { emit } from '../bridge';
import type { PortalDef, WorldDef } from '../data/world';
import { prefersReducedMotion } from '../motion';
import { Proximity } from './interactable';
import type { SoundName } from './sounds';
import { GLOW_TEXTURE, PORTAL_TEXTURE, SPARK_TEXTURE } from './textures';

const ANIM_KEY = 'portal-swirl';
const FRAME_RATE = 20; // Minecraft: one frame per game tick
const ENTER_FADE_MS = 700;
const RETURN_FADE_MS = 500;
const REDUCED_ENTER_MS = 300; // reduced motion: no fade, a short pause so the sound starts

type State = 'idle' | 'entering' | 'away';

/** The Nether portal: animated swirl, glow and particles; walking in (or clicking it) leads away. */
export class Portal {
  readonly proximity: Proximity;
  private state: State = 'idle';
  private readonly tiles: Phaser.GameObjects.Sprite[] = [];
  private readonly glow: Phaser.GameObjects.Image;
  private readonly sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly topY: number;
  private readonly fade: { r: number; g: number; b: number };
  private glowTween?: Phaser.Tweens.Tween;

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
      .setDepth(-1);

    const animated = scene.textures.get(PORTAL_TEXTURE).frameTotal > 2; // 32 frames (+ base); 1 if missing
    if (animated && !scene.anims.exists(ANIM_KEY)) {
      scene.anims.create({ key: ANIM_KEY, frames: scene.anims.generateFrameNumbers(PORTAL_TEXTURE), frameRate: FRAME_RATE, repeat: -1 });
    }
    for (let row = 0; row < def.height; row++) {
      for (let col = 0; col < def.width; col++) {
        const tile = scene.add.sprite(left + col * ts, this.topY + row * ts, PORTAL_TEXTURE, 0).setOrigin(0, 0).setAlpha(0.85).setDepth(1);
        this.tiles.push(tile);
      }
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
        tint: [0xb57bff, 0x8a3ff0, 0xe0c4ff],
        emitting: false,
      })
      .setDepth(2);

    // Clicking or tapping the portal enters it, like the prompt and the HUD button.
    scene.add
      .zone(left - ts, this.topY - ts, width + 2 * ts, height + 2 * ts)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true })
      .on('pointerup', () => this.enter());

    this.proximity = new Proximity(scene, 'portal', centerX);
  }

  get centerX(): number {
    return this.proximity.centerX;
  }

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
      for (const t of this.tiles) t.stop().setFrame(0);
      this.sparks.stop();
      return;
    }
    if (this.scene.anims.exists(ANIM_KEY)) {
      // Offset each tile's start frame a little so the swirl does not look tiled.
      this.tiles.forEach((t, i) => t.play({ key: ANIM_KEY, startFrame: (i * 7) % 32 }));
    }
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
      this.state = 'away';
      emit('portal:enter');
    };
    if (prefersReducedMotion()) {
      this.scene.time.delayedCall(REDUCED_ENTER_MS, done);
      return;
    }
    const cam = this.scene.cameras.main;
    cam.fadeOut(ENTER_FADE_MS, this.fade.r, this.fade.g, this.fade.b);
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, done);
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
      portalAnimating: this.tiles.some((t) => t.anims.isPlaying),
      portalSparks: this.sparks.emitting,
    };
  }
}
