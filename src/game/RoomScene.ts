import Phaser from 'phaser';
import { keysBelongToUi, on } from '../bridge';
import type { CharacterDef } from '../data/characters';
import { SPRITE } from '../data/characters';
import { ROOM, roomSize } from '../data/room';
import { virtualInput } from '../input-state';
import { onReducedMotionChange, prefersReducedMotion } from '../motion';
import { asset, cssVar } from '../ui/dom';
import { EnchantingTable } from './enchanting';
import { Player } from './player';
import {
  bakeRoom,
  composeBook,
  composeGlow,
  composeGlyphs,
  composeProps,
  createFallbacks,
  preloadTextures,
  PROP_TEXTURE,
  ROOM_TEXTURE,
  type TextureLoadState,
} from './textures';

export interface RoomSceneData {
  character: CharacterDef;
  onReady: () => void;
}

type MoveKeys = Record<'left' | 'right' | 'a' | 'd', Phaser.Input.Keyboard.Key>;

const CAMERA_LERP = 0.15;

export class RoomScene extends Phaser.Scene {
  private character!: CharacterDef;
  private onReady!: () => void;
  private readonly textureState: TextureLoadState = { missing: new Set(), glyphPaths: [] };
  private player!: Player;
  private table?: EnchantingTable;
  private keys?: MoveKeys;

  constructor() {
    super('room');
  }

  init(data: RoomSceneData): void {
    this.character = data.character;
    this.onReady = data.onReady;
  }

  preload(): void {
    preloadTextures(this, this.textureState);
    this.load.spritesheet(this.character.id, asset(this.character.sheet), {
      frameWidth: SPRITE.frameWidth,
      frameHeight: SPRITE.frameHeight,
    });
  }

  create(): void {
    createFallbacks(this, this.textureState.missing);
    bakeRoom(this, ROOM);
    composeProps(this);
    composeBook(this);
    composeGlow(this, cssVar('--color-enchant-glow'));
    const glyphFrames = composeGlyphs(this, this.textureState);

    const ts = ROOM.tileSize;
    const floorY = ROOM.floorRow * ts;
    const { width } = roomSize(ROOM);

    this.add.image(0, 0, ROOM_TEXTURE).setOrigin(0, 0);
    for (const prop of ROOM.props) {
      this.add.image(prop.col * ts, floorY, PROP_TEXTURE[prop.type]).setOrigin(0, 1).setDepth(5);
    }

    // The outer columns are wall; keep the player's 16px-wide sprite inside them.
    this.player = new Player(this, this.character, ROOM.spawnCol * ts + ts / 2, floorY, ts + 8, width - ts - 8);

    const tableProp = ROOM.props.find((p) => p.type === 'enchanting_table' && p.interactive);
    if (tableProp) {
      this.table = new EnchantingTable(this, ROOM, tableProp, glyphFrames, () => this.followPlayer());
      const table = this.table;
      const offInteract = on('table:interact', () => table.interact());
      const offClosed = on('panel:closed', () => table.closed());
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        offInteract();
        offClosed();
      });
    }

    if (this.input.keyboard) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      // No key capture: the page keeps arrow keys and E for panels and form controls.
      this.keys = this.input.keyboard.addKeys({ left: K.LEFT, right: K.RIGHT, a: K.A, d: K.D }, false) as MoveKeys;
      this.input.keyboard.on('keydown-E', (e: KeyboardEvent) => {
        if (!e.repeat && !keysBelongToUi(e.target) && this.table?.isNear) this.table.interact();
      });
    }

    const cam = this.cameras.main;
    this.fitCamera();
    this.followPlayer();
    onReducedMotionChange(() => cam.setLerp(this.cameraLerp(), this.cameraLerp()));
    this.scale.on(Phaser.Scale.Events.RESIZE, (size: Phaser.Structs.Size) => {
      cam.setSize(size.width, size.height);
      this.fitCamera();
    });

    this.onReady();
  }

  update(_time: number, delta: number): void {
    // Walking keys are ignored while focus is in a panel or a form control.
    const k = keysBelongToUi() ? undefined : this.keys;
    const left = virtualInput.left || !!(k && (k.left.isDown || k.a.isDown));
    const right = virtualInput.right || !!(k && (k.right.isDown || k.d.isDown));
    const dir = this.table?.locksMovement ? 0 : Number(right) - Number(left);
    this.player.update(dir, delta);
    this.table?.update(this.player.sprite.x, dir !== 0);
  }

  private followPlayer(): void {
    this.cameras.main.startFollow(this.player.sprite, true, this.cameraLerp(), this.cameraLerp());
  }

  /** Camera stays inside the room; when the screen is larger than the room, the room is centered. */
  private fitCamera(): void {
    const cam = this.cameras.main;
    const { width, height } = roomSize(ROOM);
    const extraX = Math.max(0, cam.width - width);
    const extraY = Math.max(0, cam.height - height);
    cam.setBounds(-Math.floor(extraX / 2), -Math.floor(extraY / 2), width + extraX, height + extraY);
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
      gameSize: { width: this.scale.width, height: this.scale.height },
      ...this.table?.debugState(),
    };
  }
}
