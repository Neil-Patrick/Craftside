import Phaser from 'phaser';
import { keysBelongToUi, on } from '../bridge';
import type { CharacterDef } from '../data/characters';
import { SPRITE } from '../data/characters';
import { WORLD, worldSize } from '../data/world';
import { virtualInput } from '../input-state';
import { onReducedMotionChange, prefersReducedMotion } from '../motion';
import { isMuted, onMutedChange } from '../sound-setting';
import { asset, cssVar } from '../ui/dom';
import { Parallax } from './parallax';
import { Player } from './player';
import { Portal } from './portal';
import { Sounds } from './sounds';
import {
  bakeLayers,
  composeGlow,
  composeSky,
  composeSpark,
  createFallbacks,
  layerKey,
  preloadTextures,
  SKY_TEXTURE,
  type TextureLoadState,
} from './textures';

export interface WorldSceneData {
  character: CharacterDef;
  onReady: () => void;
}

type MoveKeys = Record<'left' | 'right' | 'a' | 'd', Phaser.Input.Keyboard.Key>;

const CAMERA_LERP = 0.15;
const STEP_INTERVAL_MS = 320; // one footstep sound per this much walking
/** Far layers behind the player (depth 10), the front layer in front of them. */
const LAYER_DEPTH = { clouds: -50, hills: -40, trees: -30, main: 0, front: 20 } as const;

export class WorldScene extends Phaser.Scene {
  private character!: CharacterDef;
  private onReady!: () => void;
  private readonly textureState: TextureLoadState = { missing: new Set() };
  private readonly sounds = new Sounds(this);
  private readonly parallax = new Parallax(WORLD);
  private player!: Player;
  private portal?: Portal;
  private sky!: Phaser.GameObjects.Image;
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
    preloadTextures(this, this.textureState);
    this.sounds.preload();
    this.load.spritesheet(this.character.id, asset(this.character.sheet), {
      frameWidth: SPRITE.frameWidth,
      frameHeight: SPRITE.frameHeight,
    });
  }

  create(): void {
    createFallbacks(this, this.textureState.missing);
    this.sounds.reportMissing();
    const ts = WORLD.tileSize;
    const { width, height } = worldSize(WORLD);
    bakeLayers(this, WORLD);
    composeSky(this, cssVar('--color-sky-top'), cssVar('--color-sky-bottom'), height);
    composeGlow(this, cssVar('--color-portal-glow'));
    composeSpark(this);

    // Sky: fixed horizontally, down to the ground line (sized in fitCamera). Below the world: underground color.
    this.sky = this.add.image(0, 0, SKY_TEXTURE).setOrigin(0, 0).setScrollFactor(0, 1).setDepth(-100);
    this.cameras.main.setBackgroundColor(cssVar('--color-underground'));
    for (const layer of WORLD.layers) {
      const img = this.add.image(0, 0, layerKey(layer.id)).setOrigin(0, 0).setDepth(LAYER_DEPTH[layer.id]);
      this.parallax.add(img, layer.id);
    }

    const floorY = WORLD.floorRow * ts;
    // Keep the player's 16px-wide sprite inside the world's edges.
    this.player = new Player(this, this.character, WORLD.spawnCol * ts + ts / 2, floorY, 8, width - 8);

    const play = (name: Parameters<Sounds['play']>[0]) => this.sounds.play(name);
    const portalDef = WORLD.props.find((p) => p.type === 'portal');
    if (portalDef) this.portal = new Portal(this, WORLD, portalDef, cssVar('--color-portal'), play);

    const offInteract = on('interact', ({ id }) => {
      if (id === 'portal') this.portal?.enter();
    });
    const offReturn = on('portal:return', () => {
      if (!this.portal) return;
      // Back out of the portal: standing in it, camera on the player.
      this.player.sprite.x = this.portal.centerX;
      this.cameras.main.centerOn(this.player.sprite.x, this.cameras.main.midPoint.y);
      this.portal.returned();
    });

    if (this.input.keyboard) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      // No key capture: the page keeps arrow keys and E for overlays and form controls.
      this.keys = this.input.keyboard.addKeys({ left: K.LEFT, right: K.RIGHT, a: K.A, d: K.D }, false) as MoveKeys;
      this.input.keyboard.on('keydown-E', (e: KeyboardEvent) => {
        if (!e.repeat && !keysBelongToUi(e.target) && this.portal?.proximity.isNear) this.portal.enter();
      });
    }

    this.sound.mute = isMuted();
    const offMuted = onMutedChange((muted) => (this.sound.mute = muted));

    const cam = this.cameras.main;
    this.fitCamera();
    this.followPlayer();
    this.portal?.setMotion(prefersReducedMotion());
    const offMotion = onReducedMotionChange((reduced) => {
      cam.setLerp(this.cameraLerp(), this.cameraLerp());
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
      offMotion();
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    this.events.once(Phaser.Scenes.Events.DESTROY, cleanup);

    this.onReady();
  }

  update(_time: number, delta: number): void {
    // Walking keys are ignored while focus is in an overlay or a form control.
    const k = keysBelongToUi() ? undefined : this.keys;
    const left = virtualInput.left || !!(k && (k.left.isDown || k.a.isDown));
    const right = virtualInput.right || !!(k && (k.right.isDown || k.d.isDown));
    const dir = this.portal?.locksMovement ? 0 : Number(right) - Number(left);
    this.player.update(dir, delta);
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
      this.stepTimer = STEP_INTERVAL_MS;
    }
    this.stepTimer -= delta;
  }

  private followPlayer(): void {
    this.cameras.main.startFollow(this.player.sprite, true, this.cameraLerp(), this.cameraLerp());
  }

  /**
   * Camera stays inside the world; when the screen is larger than the world, the world is centered.
   * Parallax layers line up at the start (camera at the left edge). The sky fills the screen.
   */
  private fitCamera(): void {
    const cam = this.cameras.main;
    const { width, height } = worldSize(WORLD);
    const extraX = Math.max(0, cam.width - width);
    const extraY = Math.max(0, cam.height - height);
    const left = -Math.floor(extraX / 2);
    const top = -Math.floor(extraY / 2);
    cam.setBounds(left, top, width + extraX, height + extraY);
    this.parallax.update(left, prefersReducedMotion());
    // Sky from the top of the view down to the ground line, so the underground color shows only below.
    this.sky.setPosition(0, top).setDisplaySize(cam.width, WORLD.floorRow * WORLD.tileSize - top);
  }

  private cameraLerp(): number {
    return prefersReducedMotion() ? 1 : CAMERA_LERP;
  }

  /** Read-only snapshot for automated UI checks. */
  debugState() {
    const s = this.player.sprite;
    return {
      playerX: s.x,
      facingLeft: s.flipX,
      anim: s.anims.isPlaying ? (s.anims.currentAnim?.key ?? null) : null,
      missingTextures: [...this.textureState.missing],
      zoom: this.scale.zoom,
      cameraLerp: this.cameras.main.lerp.x,
      scrollX: this.cameras.main.scrollX,
      gameSize: { width: this.scale.width, height: this.scale.height },
      muted: this.sound.mute,
      layers: this.parallax.debugState(),
      portalX: this.portal?.centerX ?? null,
      ...this.sounds.debugState(),
      ...this.portal?.debugState(),
    };
  }
}
