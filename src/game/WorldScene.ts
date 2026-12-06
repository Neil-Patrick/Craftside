import Phaser from 'phaser';
import { emit, keysBelongToUi, on, type BridgeEvents } from '../bridge';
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
  /** null: the title screen's backdrop (no player; the camera pans slowly through the sky above the world). */
  character: CharacterDef | null;
  onReady: () => void;
}

type MoveKeys = Record<'left' | 'right' | 'a' | 'd' | 'shift', Phaser.Input.Keyboard.Key>;

const CAMERA_LERP = 0.15;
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
  /** The camera gliding down from the sky to the new player (onReady waits for it). */
  private glide?: Phaser.Tweens.Tween;
  /** Camera bounds (set in fitCamera): left and right edge; the top over the world, and of the sky above it. */
  private boundsLeft = 0;
  private boundsRight = 0;
  private worldTop = 0;
  private skyTop = 0;
  /** Where the portal's HTML sign goes; reused, sent only when it changes. */
  private readonly anchor: BridgeEvents['portal:anchor'] = { visible: false, onScreen: false, x: 0, y: 0, viewWidth: 0, zoom: 1 };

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
      if (id === 'portal' && this.player && !this.glide) this.portal?.enter();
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
      if (reduced && this.glide) this.endGlide();
      else this.fitCamera();
    });
    this.scale.on(Phaser.Scale.Events.RESIZE, (size: Phaser.Structs.Size) => {
      cam.setSize(size.width, size.height);
      if (this.glide) this.endGlide(); // its target moved: cut to the player
      else this.fitCamera();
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
   * The player for this character, standing at the spawn point; or none (null): the title screen's backdrop,
   * the camera in the sky above the world, panning slowly. From that sky view the camera glides down to the
   * new player (a cut under reduced motion). Calls onReady when done, after the glide (and `ready` is true).
   */
  setCharacter(character: CharacterDef | null, ready = true): void {
    const fromSky = !this.player || !!this.glide;
    this.cancelGlide();
    this.portal?.reset(); // Main Menu during the portal's fade, or after the island: no way in left open
    this.player?.sprite.destroy();
    this.player = null;
    this.character = character;
    const cam = this.cameras.main;
    if (character) {
      const ts = WORLD.tileSize;
      // Keep the player's 16px-wide sprite inside the world's left edge; on the right they stop partway into the fade.
      const maxX = this.endFade?.walkLimitX ?? worldSize(WORLD).width - 8;
      this.player = new Player(this, character, WORLD.spawnCol * ts + ts / 2, WORLD.floorRow * ts, 8, maxX);
      if (ready && fromSky && WORLD.menu.glideMs > 0 && !prefersReducedMotion()) {
        this.startGlide();
        return;
      }
      this.settleOnPlayer();
    } else {
      if (this.portal) this.portal.usable = false;
      cam.stopFollow();
      cam.resetFX(); // no portal fade left over the sky
      this.portal?.update(Number.NEGATIVE_INFINITY); // no prompt without a player
      this.fitCamera(); // the sky view: the camera above the world, at once
    }
    if (ready) this.onReady();
  }

  /** Over the world, following the player; the portal can be used. */
  private settleOnPlayer(): void {
    const player = this.player;
    if (!player) return;
    const cam = this.cameras.main;
    this.fitCamera();
    if (this.portal) this.portal.usable = true;
    cam.setScroll(this.playerScrollX(player.sprite.x), this.playerScrollY(player.sprite.y));
    this.followPlayer();
  }

  /** Camera x that centers this world x, inside the bounds. */
  private playerScrollX(x: number): number {
    const cam = this.cameras.main;
    return Math.max(this.boundsLeft, Math.min(this.boundsRight - cam.width, x - cam.width / 2));
  }

  /** Camera y that centers this world y, inside the bounds over the world (as following the player does). */
  private playerScrollY(y: number): number {
    const cam = this.cameras.main;
    return Math.max(this.worldTop, Math.min(worldSize(WORLD).height - cam.height, y - cam.height / 2));
  }

  /** From the sky view down to the player (WORLD.menu.glideMs, eased); then follows them and calls onReady. */
  private startGlide(): void {
    const player = this.player;
    if (!player) return;
    const cam = this.cameras.main;
    cam.stopFollow();
    this.glide = this.tweens.add({
      targets: cam,
      scrollX: this.playerScrollX(player.sprite.x),
      scrollY: this.playerScrollY(player.sprite.y),
      duration: WORLD.menu.glideMs,
      ease: 'Sine.easeInOut',
      onComplete: () => this.endGlide(),
    });
    this.fitCamera(); // keeps the sky in the bounds while gliding
  }

  /** The glide ends (or is cut short: resize, reduced motion): camera on the player, then onReady. */
  private endGlide(): void {
    if (!this.cancelGlide()) return;
    this.settleOnPlayer();
    this.onReady();
  }

  /** Stops a glide without finishing it; true if there was one. */
  private cancelGlide(): boolean {
    const glide = this.glide;
    if (!glide) return false;
    this.glide = undefined;
    glide.remove();
    return true;
  }

  /** Title screen: the camera drifts across the sky and back (still under reduced motion). */
  private pan(delta: number): void {
    if (prefersReducedMotion()) return;
    const cam = this.cameras.main;
    const max = this.boundsRight - cam.width;
    if (max <= this.boundsLeft) return;
    const x = cam.scrollX + (this.panDir * WORLD.menu.panSpeed * delta) / 1000;
    if (x >= max || x <= this.boundsLeft) this.panDir = -this.panDir;
    cam.setScroll(Math.min(max, Math.max(this.boundsLeft, x)), cam.scrollY);
  }

  /** Tells the UI where the portal's "Lapis and Lore" sign goes (CSS px over #game); only when it changed. */
  private sendPortalAnchor(): void {
    const portal = this.portal;
    if (!portal) return;
    const cam = this.cameras.main;
    const zoom = this.scale.zoom;
    const x = Math.round((portal.centerX - cam.worldView.x) * zoom);
    const y = Math.round((portal.signY - cam.worldView.y) * zoom);
    const viewWidth = Math.round(cam.width * zoom);
    const visible = !!this.player && !this.glide;
    const onScreen = x >= 0 && x <= viewWidth;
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

  /** Sizes the sky, backdrop and end fade to the view (called on resize), from the sky's top down. */
  private fitBackdrop(): void {
    const cam = this.cameras.main;
    const { width, height } = worldSize(WORLD);
    for (const { obj } of this.backdrop) {
      // One view to the left and right of the world: enough at any zoom, parallax factor or centering.
      obj.setSize(width + 2 * cam.width, height);
      obj.tilePositionX = -cam.width; // keeps the pattern anchored to world x = 0
      this.parallax.setBaseX(obj, -cam.width);
    }
    this.sky?.layout(cam.width, this.skyTop, this.worldTop);
    this.endFade?.fit(this.skyTop, height, cam.width);
  }

  update(time: number, delta: number): void {
    const reduced = prefersReducedMotion();
    if (!reduced) {
      for (const { def, obj } of this.backdrop) {
        if (def.drift) obj.tilePositionX += (def.drift * delta) / 1000;
      }
    }
    this.sky?.update(time, delta, reduced);
    this.sendPortalAnchor();
    if (!this.player) {
      this.pan(delta);
      return;
    }
    if (this.glide) {
      // Still coming down from the sky: the player stands; no portal prompt or sounds yet.
      this.player.update(0, delta, false);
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
   * Without a player (and while gliding down) the bounds also take in one more view of sky above the world:
   * with no player the camera sits up there (the title screen's view). Parallax layers line up at the start
   * (camera at the left edge). The backdrop is sized to the view.
   */
  private fitCamera(): void {
    const cam = this.cameras.main;
    const { width, height } = worldSize(WORLD);
    const extraX = Math.max(0, cam.width - width);
    const extraY = Math.max(0, cam.height - height);
    const left = -Math.floor(extraX / 2);
    // Taller screens get more sky, never more ground: the world sits on the bottom edge.
    this.worldTop = 0 - extraY; // not -0
    this.skyTop = this.worldTop - cam.height;
    this.boundsLeft = left;
    this.boundsRight = left + width + extraX;
    const top = this.player && !this.glide ? this.worldTop : this.skyTop;
    cam.setBounds(left, top, width + extraX, height - top);
    if (!this.player) cam.setScroll(Math.min(Math.max(cam.scrollX, left), this.boundsRight - cam.width), this.skyTop);
    this.fitBackdrop();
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
      /** The camera's top (world px); over the world it is worldTop, in the sky view skyTop (one view higher). */
      cameraScrollY: this.cameras.main.scrollY,
      worldTop: this.worldTop,
      skyTop: this.skyTop,
      /** The camera is gliding down from the sky to the new player. */
      gliding: !!this.glide,
      /** Where the portal's HTML sign goes (the last values sent to the UI). */
      portalAnchor: { ...this.anchor },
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
