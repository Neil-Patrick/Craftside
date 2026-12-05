import Phaser from 'phaser';
import { keysBelongToUi, on } from '../bridge';
import type { CharacterDef } from '../data/characters';
import { SPRITE } from '../data/characters';
import { ROOM, roomSize } from '../data/room';
import { virtualInput } from '../input-state';
import { onReducedMotionChange, prefersReducedMotion } from '../motion';
import { isMuted, onMutedChange } from '../sound-setting';
import { asset, cssVar } from '../ui/dom';
import { composeDecor, Decor } from './decor';
import { Door } from './door';
import { EnchantingTable } from './enchanting';
import { Parallax } from './parallax';
import { Player } from './player';
import { Sounds } from './sounds';
import {
  bakeLayer,
  composeBook,
  composeDoor,
  composeGlow,
  composeGlyphs,
  createFallbacks,
  layerKey,
  preloadTextures,
  PROP_TEXTURE,
  type TextureLoadState,
} from './textures';

export interface RoomSceneData {
  character: CharacterDef;
  onReady: () => void;
}

type MoveKeys = Record<'left' | 'right' | 'a' | 'd', Phaser.Input.Keyboard.Key>;

const CAMERA_LERP = 0.15;
const STEP_INTERVAL_MS = 320; // one footstep sound per this much walking
const LAYER_DEPTH = { back: -10, main: 0 } as const;

export class RoomScene extends Phaser.Scene {
  private character!: CharacterDef;
  private onReady!: () => void;
  private readonly textureState: TextureLoadState = { missing: new Set(), glyphPaths: [] };
  private readonly sounds = new Sounds(this);
  private readonly parallax = new Parallax(ROOM);
  private player!: Player;
  private door?: Door;
  private table?: EnchantingTable;
  private decor!: Decor;
  private keys?: MoveKeys;
  private stepTimer = 0;

  constructor() {
    super('room');
  }

  init(data: RoomSceneData): void {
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
    for (const layer of ROOM.layers) bakeLayer(this, ROOM, layer);
    composeDoor(this, cssVar('--color-doorway'));
    composeBook(this);
    composeGlow(this, cssVar('--color-enchant-glow'));
    composeDecor(this, cssVar('--color-candle-glow'));
    const glyphFrames = composeGlyphs(this, this.textureState);

    const ts = ROOM.tileSize;
    const floorY = ROOM.floorRow * ts;
    const { width } = roomSize(ROOM);
    const play = (name: Parameters<Sounds['play']>[0]) => this.sounds.play(name);

    // Tile layers, far to near (the front layer has decor only).
    for (const layer of ROOM.layers) {
      if (!layer.tiles?.length || layer.id === 'front') continue;
      const img = this.add.image((layer.originCol ?? 0) * ts, 0, layerKey(layer.id)).setOrigin(0, 0);
      this.parallax.add(img.setDepth(LAYER_DEPTH[layer.id]), layer.id);
    }
    this.decor = new Decor(this, ROOM, this.parallax);

    // The player starts in front of the spawn prop (the door). The outer columns are wall:
    // keep the player's 16px-wide sprite inside them.
    const spawn = ROOM.props.find((p) => p.id === ROOM.spawn);
    if (!spawn) throw new Error(`room.json: spawn "${ROOM.spawn}" is not a prop id`);
    this.player = new Player(this, this.character, spawn.col * ts + ts / 2, floorY, ts + 8, width - ts - 8);

    for (const prop of ROOM.props) {
      if (prop.type === 'door') {
        this.door = new Door(this, ROOM, prop, this.player, play);
      } else if (prop.interactive) {
        this.table = new EnchantingTable(this, ROOM, prop, glyphFrames, () => this.followPlayer(), play);
      } else {
        this.add.image(prop.col * ts, floorY, PROP_TEXTURE[prop.type]).setOrigin(0, 1).setDepth(5);
      }
    }

    const offInteract = on('interact', ({ id }) => {
      if (id === 'table') this.table?.interact();
      else this.door?.leave();
    });
    const offClosed = on('panel:closed', () => this.table?.closed());

    if (this.input.keyboard) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      // No key capture: the page keeps arrow keys and E for panels and form controls.
      this.keys = this.input.keyboard.addKeys({ left: K.LEFT, right: K.RIGHT, a: K.A, d: K.D }, false) as MoveKeys;
      this.input.keyboard.on('keydown-E', (e: KeyboardEvent) => {
        if (e.repeat || keysBelongToUi(e.target)) return;
        if (this.table?.proximity.isNear) this.table.interact();
        else if (this.door?.proximity.isNear) this.door.leave();
      });
    }

    this.sound.mute = isMuted();
    const offMuted = onMutedChange((muted) => (this.sound.mute = muted));

    const cam = this.cameras.main;
    this.fitCamera();
    this.followPlayer();
    this.decor.setMotion(prefersReducedMotion());
    const offMotion = onReducedMotionChange((reduced) => {
      cam.setLerp(this.cameraLerp(), this.cameraLerp());
      this.decor.setMotion(reduced);
      this.fitCamera();
    });
    this.scale.on(Phaser.Scale.Events.RESIZE, (size: Phaser.Structs.Size) => {
      cam.setSize(size.width, size.height);
      this.fitCamera();
    });

    // Stop listening to the page when the scene ends (leaving destroys the game).
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      offInteract();
      offClosed();
      offMuted();
      offMotion();
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    this.events.once(Phaser.Scenes.Events.DESTROY, cleanup);

    this.onReady();
  }

  update(_time: number, delta: number): void {
    // Walking keys are ignored while focus is in a panel or a form control.
    const k = keysBelongToUi() ? undefined : this.keys;
    const left = virtualInput.left || !!(k && (k.left.isDown || k.a.isDown));
    const right = virtualInput.right || !!(k && (k.right.isDown || k.d.isDown));
    const locked = this.table?.locksMovement || this.door?.locksMovement;
    const dir = locked ? 0 : Number(right) - Number(left);
    this.player.update(dir, delta);
    this.footsteps(this.player.isWalking, delta);
    const x = this.player.sprite.x;
    this.table?.update(x, dir !== 0);
    this.door?.update(x);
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
   * Camera stays inside the room; when the screen is larger than the room, the room is centered.
   * Parallax layers line up when the camera is centered on the enchanting table.
   */
  private fitCamera(): void {
    const cam = this.cameras.main;
    const { width, height } = roomSize(ROOM);
    const extraX = Math.max(0, cam.width - width);
    const extraY = Math.max(0, cam.height - height);
    const left = -Math.floor(extraX / 2);
    cam.setBounds(left, -Math.floor(extraY / 2), width + extraX, height + extraY);

    const anchorX = this.table?.proximity.centerX ?? width / 2;
    const anchorScroll = Phaser.Math.Clamp(anchorX - cam.width / 2, left, left + width + extraX - cam.width);
    this.parallax.update(anchorScroll, prefersReducedMotion());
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
      glyphTextures: this.textureState.glyphPaths.length,
      zoom: this.scale.zoom,
      cameraLerp: this.cameras.main.lerp.x,
      scrollX: this.cameras.main.scrollX,
      gameSize: { width: this.scale.width, height: this.scale.height },
      muted: this.sound.mute,
      layers: this.parallax.debugState(),
      decorCount: this.decor.count,
      ...this.sounds.debugState(),
      ...this.door?.debugState(),
      ...this.table?.debugState(),
    };
  }
}
