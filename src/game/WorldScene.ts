import Phaser from 'phaser';
import { keysBelongToUi, on } from '../bridge';
import type { CharacterDef } from '../data/characters';
import { CHARACTERS, SPRITE } from '../data/characters';
import { WORLD, worldSize, type BackdropDef } from '../data/world';
import { virtualInput } from '../input-state';
import { onReducedMotionChange, prefersReducedMotion } from '../motion';
import { getSetting, onSettingChange } from '../settings';
import { asset, cssVar } from '../ui/dom';
import { EndFade } from './end-fade';
import { Parallax } from './parallax';
import { Player } from './player';
import { Portal } from './portal';
import { Sky } from './sky';
import { Sounds } from './sounds';
import {
  backdropKey,
  bakeLayers,
  composeGlow,
  composeSpark,
  layerKey,
  preloadWorldArt,
  trackLoadErrors,
  type TextureLoadState,
} from './textures';

export interface WorldSceneData {
  /** null: the title screen's backdrop (no player; the camera pans slowly). */
  character: CharacterDef | null;
  onReady: () => void;
}

type MoveKeys = Record<'left' | 'right' | 'a' | 'd' | 'shift', Phaser.Input.Keyboard.Key>;

const CAMERA_LERP = 0.15;
/** Behind the title screen: the camera pans this fast (px/s), back and forth across the world. */
const MENU_PAN_SPEED = 6;
const STEP_INTERVAL_MS = 320; // one footstep sound per this much walking
/**
 * The sky farthest back, then the backdrop images (in their listed order), the main layer behind the player
 * (depth 10), front in front; the lantern glow between the ground and the player; the end fade over all.
 */
const SKY_DEPTH = -110;
const BACKDROP_DEPTH = -100;
const LAYER_DEPTH: Record<string, number> = { main: 0, front: 20 };
const LANTERN_GLOW_DEPTH = 5;
const END_FADE_DEPTH = 1000;

interface Backdrop {
  def: BackdropDef;
  obj: Phaser.GameObjects.TileSprite;
}

export class WorldScene extends Phaser.Scene {
  private character: CharacterDef | null = null;
  private onReady!: () => void;
  private readonly textureState: TextureLoadState = { missing: new Set() };
  private readonly sounds = new Sounds(this);
  private readonly parallax = new Parallax();
  private player: Player | null = null;
  private panDir = 1;
  private portal?: Portal;
  private readonly backdrop: Backdrop[] = [];
  /** Set in create (debugState can be read while the scene still loads). */
  private sky?: Sky;
  private endFade?: EndFade;
  private keys?: MoveKeys;
  private stepTimer = 0;

  constructor() {
    super('world');
  }

  init(data: WorldSceneData): void {
    this.character = data.character;
    this.onReady = data.onReady;
  }

  preload(): void {
    trackLoadErrors(this, this.textureState);
    preloadWorldArt(this, WORLD);
    this.sounds.preload();
    // Every character (two small sheets), so the title screen can switch to any of them without loading.
    for (const c of CHARACTERS) {
      this.load.spritesheet(c.id, asset(c.sheet), { frameWidth: SPRITE.frameWidth, frameHeight: SPRITE.frameHeight });
    }
  }

  create(): void {
    this.sounds.reportMissing();
    bakeLayers(this, WORLD);
    composeGlow(this, cssVar('--color-portal-glow'));
    composeSpark(this);

    this.createBackdrop();
    this.cameras.main.setBackgroundColor(cssVar('--color-underground')); // below the world on tall screens
    const tinted = new Map<string, Phaser.GameObjects.TileSprite | Phaser.GameObjects.Image>(this.backdrop.map((b) => [b.def.id, b.obj]));
    for (const layer of WORLD.layers) {
      const img = this.add.image(0, 0, layerKey(layer.id)).setOrigin(0, 0).setDepth(LAYER_DEPTH[layer.id] ?? 0);
      this.parallax.add(img, layer);
      tinted.set(layer.id, img);
    }
    this.sky = new Sky(this, WORLD, worldSize(WORLD).height, SKY_DEPTH, tinted, LANTERN_GLOW_DEPTH);
    this.endFade = new EndFade(this, WORLD, END_FADE_DEPTH);

    const play = (name: Parameters<Sounds['play']>[0]) => this.sounds.play(name);
    const portalDef = WORLD.props.find((p) => p.type === 'portal');
    if (portalDef) this.portal = new Portal(this, WORLD, portalDef, cssVar('--color-portal'), play);

    const offInteract = on('interact', ({ id }) => {
      if (id === 'portal' && this.player) this.portal?.enter();
    });
    const offReturn = on('portal:return', () => {
      if (!this.portal) return;
      if (!this.player) {
        this.portal.reset(); // no one to step out: just close it (and clear its fade)
        return;
      }
      // Back out of the portal: standing in it, camera on the player.
      this.player.sprite.x = this.portal.centerX;
      this.cameras.main.centerOn(this.player.sprite.x, this.cameras.main.midPoint.y);
      this.portal.returned();
    });

    if (this.input.keyboard) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      // No key capture: the page keeps arrow keys and E for overlays and form controls.
      this.keys = this.input.keyboard.addKeys({ left: K.LEFT, right: K.RIGHT, a: K.A, d: K.D, shift: K.SHIFT }, false) as MoveKeys;
      this.input.keyboard.on('keydown-E', (e: KeyboardEvent) => {
        if (!e.repeat && this.player && !keysBelongToUi(e.target) && this.portal?.proximity.isNear) this.portal.enter();
      });
    }

    this.sound.mute = getSetting('muted');
    this.sound.volume = getSetting('volume');
    const offMuted = onSettingChange('muted', (muted) => (this.sound.mute = muted));
    const offVolume = onSettingChange('volume', (volume) => (this.sound.volume = volume));

    const cam = this.cameras.main;
    this.fitCamera();
    this.setCharacter(this.character, false);
    this.portal?.setMotion(prefersReducedMotion());
    const offMotion = onReducedMotionChange((reduced) => {
      if (this.player) cam.setLerp(this.cameraLerp(), this.cameraLerp());
      this.portal?.setMotion(reduced);
      this.fitCamera();
    });
    this.scale.on(Phaser.Scale.Events.RESIZE, (size: Phaser.Structs.Size) => {
      cam.setSize(size.width, size.height);
      this.fitCamera();
    });

    // Stop listening to the page when the scene ends.
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      offInteract();
      offReturn();
      offMuted();
      offVolume();
      offMotion();
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    this.events.once(Phaser.Scenes.Events.DESTROY, cleanup);

    this.onReady();
  }

  /**
   * The player for this character, standing at the spawn point with the camera on them; or none (null): the
   * title screen's backdrop, the camera panning slowly. Calls onReady when done (and `ready` is true).
   */
  setCharacter(character: CharacterDef | null, ready = true): void {
    this.portal?.reset(); // Main Menu during the portal's fade, or after the island: no way in left open
    this.player?.sprite.destroy();
    this.player = null;
    this.character = character;
    if (this.portal) this.portal.usable = !!character;
    const cam = this.cameras.main;
    if (character) {
      const ts = WORLD.tileSize;
      // Keep the player's 16px-wide sprite inside the world's left edge; on the right they stop partway into the fade.
      const maxX = this.endFade?.walkLimitX ?? worldSize(WORLD).width - 8;
      this.player = new Player(this, character, WORLD.spawnCol * ts + ts / 2, WORLD.floorRow * ts, 8, maxX);
      this.followPlayer();
      cam.centerOn(this.player.sprite.x, cam.midPoint.y);
    } else {
      cam.stopFollow();
      this.portal?.update(Number.NEGATIVE_INFINITY); // no prompt without a player
    }
    if (ready) this.onReady();
  }

  /** Title screen: the camera drifts across the world and back (still under reduced motion). */
  private pan(delta: number): void {
    if (prefersReducedMotion()) return;
    const cam = this.cameras.main;
    const bounds = cam.getBounds();
    const max = bounds.x + bounds.width - cam.width;
    if (max <= bounds.x) return;
    const x = cam.scrollX + (this.panDir * MENU_PAN_SPEED * delta) / 1000;
    if (x >= max || x <= bounds.x) this.panDir = -this.panDir;
    cam.setScroll(Math.min(max, Math.max(bounds.x, x)), cam.scrollY);
  }

  /**
   * Painted background, far to near: each repeats sideways (a TileSprite, top at y = 0, as tall as the world)
   * and scrolls through the parallax. The sky behind it is drawn by Sky.
   */
  private createBackdrop(): void {
    const { height } = worldSize(WORLD);
    WORLD.backdrop.forEach((def, i) => {
      const obj = this.add.tileSprite(0, 0, 1, height, backdropKey(def.id)).setOrigin(0, 0).setDepth(BACKDROP_DEPTH + i);
      this.parallax.add(obj, def);
      this.backdrop.push({ def, obj });
    });
  }

  /** Sizes the sky, backdrop and end fade to the view (called on resize); `top`: the camera bounds' top. */
  private fitBackdrop(top: number): void {
    const cam = this.cameras.main;
    const { width, height } = worldSize(WORLD);
    for (const { obj } of this.backdrop) {
      // One view to the left and right of the world: enough at any zoom, parallax factor or centering.
      obj.setSize(width + 2 * cam.width, height);
      obj.tilePositionX = -cam.width; // keeps the pattern anchored to world x = 0
      this.parallax.setBaseX(obj, -cam.width);
    }
    this.sky?.layout(cam.width, top);
    this.endFade?.fit(top, height, cam.width);
  }

  update(time: number, delta: number): void {
    const reduced = prefersReducedMotion();
    if (!reduced) {
      for (const { def, obj } of this.backdrop) {
        if (def.drift) obj.tilePositionX += (def.drift * delta) / 1000;
      }
    }
    this.sky?.update(time, delta, reduced);
    if (!this.player) {
      this.pan(delta);
      return;
    }
    // Walking keys are ignored while focus is in an overlay or a form control.
    const k = keysBelongToUi() ? undefined : this.keys;
    const left = virtualInput.left || !!(k && (k.left.isDown || k.a.isDown));
    const right = virtualInput.right || !!(k && (k.right.isDown || k.d.isDown));
    const dir = this.portal?.locksMovement ? 0 : Number(right) - Number(left);
    const sprint = virtualInput.sprint || !!(k && k.shift.isDown);
    this.player.update(dir, delta, sprint);
    this.footsteps(this.player.isWalking, delta);
    this.portal?.update(this.player.sprite.x);
  }

  /** One step sound right away, then one per interval while walking. */
  private footsteps(walking: boolean, delta: number): void {
    if (!walking) {
      this.stepTimer = 0;
      return;
    }
    if (this.stepTimer <= 0) {
      this.sounds.play('step');
      this.stepTimer = STEP_INTERVAL_MS / (this.player?.sprinting ? WORLD.player.sprintFactor : 1);
    }
    this.stepTimer -= delta;
  }

  private followPlayer(): void {
    if (this.player) this.cameras.main.startFollow(this.player.sprite, true, this.cameraLerp(), this.cameraLerp());
  }

  /**
   * Camera stays inside the world; a screen wider than the world centers it, a taller one shows more sky.
   * Parallax layers line up at the start (camera at the left edge). The backdrop is sized to the view.
   */
  private fitCamera(): void {
    const cam = this.cameras.main;
    const { width, height } = worldSize(WORLD);
    const extraX = Math.max(0, cam.width - width);
    const extraY = Math.max(0, cam.height - height);
    const left = -Math.floor(extraX / 2);
    // Taller screens get more sky, never more ground: the world sits on the bottom edge.
    const top = -extraY;
    cam.setBounds(left, top, width + extraX, height + extraY);
    this.fitBackdrop(top);
    this.parallax.update(left, prefersReducedMotion());
  }

  private cameraLerp(): number {
    return prefersReducedMotion() ? 1 : CAMERA_LERP;
  }

  /** Read-only snapshot for automated UI checks. */
  debugState() {
    const s = this.player?.sprite;
    return {
      character: this.character?.id ?? null,
      playerX: s?.x ?? null,
      facingLeft: s?.flipX ?? false,
      sprinting: this.player?.sprinting ?? false,
      anim: s?.anims.isPlaying ? (s.anims.currentAnim?.key ?? null) : null,
      missingTextures: [...this.textureState.missing],
      backdrop: this.backdrop.map(({ def, obj }) => ({
        id: def.id,
        loaded: obj.texture.key !== '__MISSING',
        tileX: obj.tilePositionX,
      })),
      sky: this.sky?.debugState() ?? null,
      fadeStartX: this.endFade?.startX ?? null,
      walkLimitX: this.endFade?.walkLimitX ?? null,
      zoom: this.scale.zoom,
      cameraLerp: this.cameras.main.lerp.x,
      /** The portal's purple fade still covering the view (running or finished). */
      cameraFaded: this.cameras.main.fadeEffect.isRunning || (this.cameras.main.fadeEffect.isComplete && this.cameras.main.fadeEffect.direction),
      scrollX: this.cameras.main.scrollX,
      gameSize: { width: this.scale.width, height: this.scale.height },
      muted: this.sound.mute,
      volume: this.sound.volume,
      layers: this.parallax.debugState(),
      portalX: this.portal?.centerX ?? null,
      ...this.sounds.debugState(),
      ...this.portal?.debugState(),
    };
  }
}
