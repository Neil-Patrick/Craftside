import Phaser from 'phaser';
import { keysBelongToUi, on } from '../bridge';
import type { CharacterDef } from '../data/characters';
import { CHARACTERS, SPRITE } from '../data/characters';
import { WORLD, worldSize, type BackdropDef } from '../data/world';
import { virtualInput } from '../input-state';
import { onReducedMotionChange, prefersReducedMotion } from '../motion';
import { getSetting, onSettingChange } from '../settings';
import { asset, cssVar } from '../ui/dom';
import { Parallax } from './parallax';
import { Player } from './player';
import { Portal } from './portal';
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
/** Backdrop images far behind (in their listed order), the main layer behind the player (depth 10), front in front. */
const BACKDROP_DEPTH = -100;
const LAYER_DEPTH: Record<string, number> = { main: 0, front: 20 };

interface Backdrop {
  def: BackdropDef;
  obj: Phaser.GameObjects.TileSprite | Phaser.GameObjects.Image;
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
  /** Above the world on tall screens: the sky image's top color, so the sky has no edge. */
  private skyAbove?: Phaser.GameObjects.Rectangle;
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
    for (const layer of WORLD.layers) {
      const img = this.add.image(0, 0, layerKey(layer.id)).setOrigin(0, 0).setDepth(LAYER_DEPTH[layer.id] ?? 0);
      this.parallax.add(img, layer);
    }

    const play = (name: Parameters<Sounds['play']>[0]) => this.sounds.play(name);
    const portalDef = WORLD.props.find((p) => p.type === 'portal');
    if (portalDef) this.portal = new Portal(this, WORLD, portalDef, cssVar('--color-portal'), play);

    const offInteract = on('interact', ({ id }) => {
      if (id === 'portal' && this.player) this.portal?.enter();
    });
    const offReturn = on('portal:return', () => {
      if (!this.portal || !this.player) return;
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
    this.portal?.cancelEnter(); // Main Menu during the portal's fade: the way in is called off
    this.player?.sprite.destroy();
    this.player = null;
    this.character = character;
    const cam = this.cameras.main;
    if (character) {
      const ts = WORLD.tileSize;
      // Keep the player's 16px-wide sprite inside the world's edges.
      this.player = new Player(this, character, WORLD.spawnCol * ts + ts / 2, WORLD.floorRow * ts, 8, worldSize(WORLD).width - 8);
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
   * Painted background, far to near. Fixed images stay put sideways but move vertically with the world
   * (scroll factor 0, 1), so they keep their place on the horizon on tall screens. The others repeat
   * sideways (TileSprites, top at y = 0, as tall as the world) and scroll through the parallax.
   */
  private createBackdrop(): void {
    const { height } = worldSize(WORLD);
    WORLD.backdrop.forEach((def, i) => {
      const depth = BACKDROP_DEPTH + i;
      const key = backdropKey(def.id);
      let obj: Backdrop['obj'];
      if (def.fixed && def.viewX !== undefined) {
        obj = this.add.image(0, def.centerY ?? height / 2, key).setScrollFactor(0, 1);
      } else {
        obj = this.add.tileSprite(0, 0, 1, height, key).setOrigin(0, 0);
        if (def.fixed) obj.setScrollFactor(0, 1);
        else this.parallax.add(obj, def);
      }
      this.backdrop.push({ def, obj: obj.setDepth(depth) });
    });
    const sky = WORLD.backdrop[0];
    if (sky?.fixed && this.textures.exists(backdropKey(sky.id))) {
      const top = this.textures.getPixel(0, 0, backdropKey(sky.id));
      if (top) {
        this.skyAbove = this.add
          .rectangle(0, 0, 1, 1, top.color)
          .setOrigin(0, 1)
          .setScrollFactor(0, 1)
          .setDepth(BACKDROP_DEPTH - 1);
      }
    }
  }

  /** Sizes the backdrop to the view (called on resize): fixed ones fill it, repeating ones cover every scroll position. */
  private fitBackdrop(): void {
    const cam = this.cameras.main;
    const { width, height } = worldSize(WORLD);
    for (const { def, obj } of this.backdrop) {
      if (obj instanceof Phaser.GameObjects.Image) {
        obj.x = Math.round(cam.width * (def.fixed ? (def.viewX ?? 0.5) : 0.5));
      } else if (def.fixed) {
        obj.setSize(cam.width, height);
      } else {
        // One view to the left and right of the world: enough at any zoom, parallax factor or centering.
        obj.setSize(width + 2 * cam.width, height);
        obj.tilePositionX = -cam.width; // keeps the pattern anchored to world x = 0
        this.parallax.setBaseX(obj, -cam.width);
      }
    }
    this.skyAbove?.setSize(cam.width, Math.max(0, cam.height));
  }

  update(_time: number, delta: number): void {
    if (!prefersReducedMotion()) {
      for (const { def, obj } of this.backdrop) {
        if (!def.fixed && def.drift && obj instanceof Phaser.GameObjects.TileSprite) obj.tilePositionX += (def.drift * delta) / 1000;
      }
    }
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
        tileX: obj instanceof Phaser.GameObjects.TileSprite ? obj.tilePositionX : null,
      })),
      zoom: this.scale.zoom,
      cameraLerp: this.cameras.main.lerp.x,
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
