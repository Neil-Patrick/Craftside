import Phaser from 'phaser';
import type { CharacterDef } from '../data/characters';
import { SPRITE } from '../data/characters';
import { ROOM, roomSize } from '../data/room';
import { virtualInput } from '../input-state';
import { onReducedMotionChange, prefersReducedMotion } from '../motion';
import { asset } from '../ui/dom';
import { Player } from './player';
import { bakeRoom, composeProps, createFallbacks, preloadBlocks, PROP_TEXTURE, ROOM_TEXTURE } from './textures';

export interface RoomSceneData {
  character: CharacterDef;
  onReady: () => void;
}

type MoveKeys = Record<'left' | 'right' | 'a' | 'd', Phaser.Input.Keyboard.Key>;

const CAMERA_LERP = 0.15;

export class RoomScene extends Phaser.Scene {
  private character!: CharacterDef;
  private onReady!: () => void;
  private readonly missingTextures = new Set<string>();
  private player!: Player;
  private keys?: MoveKeys;

  constructor() {
    super('room');
  }

  init(data: RoomSceneData): void {
    this.character = data.character;
    this.onReady = data.onReady;
  }

  preload(): void {
    preloadBlocks(this, this.missingTextures);
    this.load.spritesheet(this.character.id, asset(this.character.sheet), {
      frameWidth: SPRITE.frameWidth,
      frameHeight: SPRITE.frameHeight,
    });
  }

  create(): void {
    createFallbacks(this, this.missingTextures);
    bakeRoom(this, ROOM);
    composeProps(this);

    const ts = ROOM.tileSize;
    const floorY = ROOM.floorRow * ts;
    const { width } = roomSize(ROOM);

    this.add.image(0, 0, ROOM_TEXTURE).setOrigin(0, 0);
    for (const prop of ROOM.props) {
      this.add.image(prop.col * ts, floorY, PROP_TEXTURE[prop.type]).setOrigin(0, 1).setDepth(5);
    }

    // The outer columns are wall; keep the player's 16px-wide sprite inside them.
    this.player = new Player(this, this.character, ROOM.spawnCol * ts + ts / 2, floorY, ts + 8, width - ts - 8);

    if (this.input.keyboard) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      this.keys = this.input.keyboard.addKeys({ left: K.LEFT, right: K.RIGHT, a: K.A, d: K.D }) as MoveKeys;
    }

    const cam = this.cameras.main;
    this.fitCamera();
    cam.startFollow(this.player.sprite, true, this.cameraLerp(), this.cameraLerp());
    onReducedMotionChange(() => cam.setLerp(this.cameraLerp(), this.cameraLerp()));
    this.scale.on(Phaser.Scale.Events.RESIZE, (size: Phaser.Structs.Size) => {
      cam.setSize(size.width, size.height);
      this.fitCamera();
    });

    this.onReady();
  }

  update(_time: number, delta: number): void {
    const k = this.keys;
    const left = virtualInput.left || !!(k && (k.left.isDown || k.a.isDown));
    const right = virtualInput.right || !!(k && (k.right.isDown || k.d.isDown));
    this.player.update(Number(right) - Number(left), delta);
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
      anim: s.anims.isPlaying ? s.anims.currentAnim?.key ?? null : null,
      missingTextures: [...this.missingTextures],
      zoom: this.scale.zoom,
      cameraLerp: this.cameras.main.lerp.x,
      gameSize: { width: this.scale.width, height: this.scale.height },
    };
  }
}
