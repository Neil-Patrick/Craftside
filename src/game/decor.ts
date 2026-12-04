import Phaser from 'phaser';
import type { DecorType, LayerDef, RoomDef } from '../data/room';
import { roomSize } from '../data/room';
import type { Parallax } from './parallax';
import { blockKey, canvasTexture, composeGlow, mcKey, source } from './textures';

/** Depth of decor per layer: far decor sits behind the props, near decor in front of the player. */
const DEPTH: Record<LayerDef['id'], number> = { back: -5, main: 6, front: 20 };
const FRONT_TINT = 0x7a7a7a; // near silhouettes are darker
const GLINT_TEXTURE = mcKey('particle/glow');
const FLAME_TEXTURE = mcKey('particle/flame');

const KEY = {
  endRod: 'decor:end_rod',
  candle: 'decor:candle',
  purpleCandle: 'decor:purple_candle',
  lantern: 'decor:lantern',
  chain: 'decor:chain',
  glowWhite: 'glow:white',
  glowWarm: 'glow:warm',
} as const;

const AMETHYST: Partial<Record<DecorType, string>> = {
  amethyst_cluster: blockKey('amethyst_cluster'),
  large_amethyst_bud: blockKey('large_amethyst_bud'),
  medium_amethyst_bud: blockKey('medium_amethyst_bud'),
  small_amethyst_bud: blockKey('small_amethyst_bud'),
};

/**
 * Side-view sprites cropped from the block model textures (UV maps):
 * end rod: rod 2x15 at (0,0), base edge 4x1 at (2,7); candle: wick 1x1 at (0,5), side 2x6 at (0,8);
 * lantern: first animation frame, cap and body 6x9 at (0,0); chain: one 3px-wide strand at (0,0).
 */
export function composeDecor(scene: Phaser.Scene, warmColor: string): void {
  const endRod = canvasTexture(scene, KEY.endRod, 4, 16);
  endRod.context.drawImage(source(scene, blockKey('end_rod')), 0, 0, 2, 15, 1, 0, 2, 15);
  endRod.context.drawImage(source(scene, blockKey('end_rod')), 2, 7, 4, 1, 0, 15, 4, 1);
  endRod.refresh();

  for (const [key, block] of [
    [KEY.candle, 'candle_lit'],
    [KEY.purpleCandle, 'purple_candle_lit'],
  ] as const) {
    const candle = canvasTexture(scene, key, 2, 7);
    candle.context.drawImage(source(scene, blockKey(block)), 0, 5, 1, 1, 0, 0, 1, 1);
    candle.context.drawImage(source(scene, blockKey(block)), 0, 8, 2, 6, 0, 1, 2, 6);
    candle.refresh();
  }

  const lantern = canvasTexture(scene, KEY.lantern, 6, 9);
  lantern.context.drawImage(source(scene, blockKey('lantern')), 0, 0, 6, 9, 0, 0, 6, 9);
  lantern.refresh();

  const chain = canvasTexture(scene, KEY.chain, 3, 16);
  chain.context.drawImage(source(scene, blockKey('iron_chain')), 0, 0, 3, 16, 0, 0, 3, 16);
  chain.refresh();

  composeGlow(scene, '#ffffff', KEY.glowWhite, 20);
  composeGlow(scene, warmColor, KEY.glowWarm, 32);
}

/** Places the decor from room.json and runs its small effects (bob, flicker, glints). */
export class Decor {
  private readonly floaters: { obj: Phaser.GameObjects.Image; restY: number }[] = [];
  private readonly flames: Phaser.GameObjects.Image[] = [];
  private readonly lights: Phaser.GameObjects.Image[] = [];
  private readonly tweens: Phaser.Tweens.Tween[] = [];
  private readonly glints?: Phaser.GameObjects.Particles.ParticleEmitter;
  readonly count: number;

  constructor(
    private readonly scene: Phaser.Scene,
    room: RoomDef,
    parallax: Parallax,
  ) {
    const ts = room.tileSize;
    const crystals: Phaser.Geom.Rectangle[] = [];

    for (const d of room.decor) {
      const layer = d.layer ?? 'main';
      const depth = DEPTH[layer];
      const x = Math.round(d.x * ts);
      const y = Math.round(d.y * ts);
      const add = <T extends Phaser.GameObjects.Image | Phaser.GameObjects.TileSprite>(obj: T): T => {
        obj.setDepth(depth);
        parallax.add(obj, layer);
        return obj;
      };

      const crystal = AMETHYST[d.type];
      if (crystal) {
        const img = add(scene.add.image(x, y, crystal).setOrigin(0.5, 1));
        if (layer === 'main') crystals.push(new Phaser.Geom.Rectangle(x - 6, y - 12, 12, 12));
        this.tint(img, layer);
        continue;
      }

      switch (d.type) {
        case 'end_rod': {
          // Floating rods with a soft white glow.
          const glow = add(scene.add.image(x, y - 8, KEY.glowWhite).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.3));
          glow.setDepth(depth - 1);
          const rod = add(scene.add.image(x, y, KEY.endRod).setOrigin(0.5, 1));
          this.floaters.push({ obj: rod, restY: rod.y }, { obj: glow, restY: glow.y });
          break;
        }
        case 'candle':
        case 'purple_candle': {
          const key = d.type === 'candle' ? KEY.candle : KEY.purpleCandle;
          const candle = add(scene.add.image(x, y, key).setOrigin(0.5, 1));
          this.tint(candle, layer);
          // Flame above the wick (left column of the 2px candle), half the particle's size.
          const flame = add(scene.add.image(x - 0.5, y - 7, FLAME_TEXTURE).setOrigin(0.5, 1).setScale(0.5));
          const glow = add(scene.add.image(x, y - 8, KEY.glowWarm).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.35));
          glow.setDepth(depth - 1);
          this.flames.push(flame);
          this.lights.push(glow);
          break;
        }
        case 'lantern': {
          // Hangs from the ceiling: chain from y down `drop` px, lantern below it.
          const drop = d.drop ?? 8;
          add(scene.add.tileSprite(x, y, 3, drop, KEY.chain).setOrigin(0.5, 0));
          add(scene.add.image(x, y + drop, KEY.lantern).setOrigin(0.5, 0));
          const glow = add(scene.add.image(x, y + drop + 5, KEY.glowWarm).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.45));
          glow.setDepth(depth - 1).setScale(1.5);
          this.lights.push(glow);
          break;
        }
        case 'pillar': {
          // A near wooden pillar, floor to ceiling, as a dark silhouette in front of the room.
          const height = roomSize(room).height;
          const pillar = add(scene.add.tileSprite(x, y, ts, height, blockKey('dark_oak_log')).setOrigin(0.5, 1));
          pillar.setTint(FRONT_TINT);
          break;
        }
      }
    }
    this.count = room.decor.length;

    if (crystals.length) {
      // Occasional glints on the amethyst; a few particles at most.
      const zone = {
        getRandomPoint: (point: Phaser.Types.Math.Vector2Like) => {
          const rect = crystals[Math.floor(Math.random() * crystals.length)];
          point.x = rect.x + Math.random() * rect.width;
          point.y = rect.y + Math.random() * rect.height;
          return point;
        },
      };
      this.glints = scene.add
        .particles(0, 0, GLINT_TEXTURE, {
          lifespan: 600,
          frequency: 700,
          quantity: 1,
          maxAliveParticles: 3,
          scale: { start: 0.5, end: 0 },
          alpha: { start: 1, end: 0 },
          blendMode: Phaser.BlendModes.ADD,
          emitZone: { type: 'random', source: zone as Phaser.Types.GameObjects.Particles.RandomZoneSource },
        })
        .setDepth(DEPTH.main + 1);
    }
  }

  /** Effects on or off: under reduced motion everything stays lit but still. */
  setMotion(reduced: boolean): void {
    for (const t of this.tweens) t.remove();
    this.tweens.length = 0;
    for (const { obj, restY } of this.floaters) obj.y = restY;
    for (const f of this.flames) f.setScale(0.5).setAlpha(1);
    for (const l of this.lights) l.setAlpha(0.35);

    if (reduced) {
      this.glints?.stop();
      return;
    }
    this.glints?.start();
    const tw = this.scene.tweens;
    for (const { obj, restY } of this.floaters) {
      this.tweens.push(
        tw.add({ targets: obj, y: restY - 2, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: Math.random() * 900 }),
      );
    }
    for (const flame of this.flames) {
      this.tweens.push(
        tw.add({ targets: flame, scaleY: 0.42, alpha: 0.8, duration: 140 + Math.random() * 120, yoyo: true, repeat: -1, delay: Math.random() * 200 }),
      );
    }
    for (const light of this.lights) {
      this.tweens.push(tw.add({ targets: light, alpha: 0.25, duration: 600 + Math.random() * 500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
    }
  }

  private tint(img: Phaser.GameObjects.Image, layer: LayerDef['id']): void {
    if (layer === 'back') img.setTint(0x8a8296); // as dim as the back wall shade
  }
}
