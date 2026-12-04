import type Phaser from 'phaser';
import type { LegendEntry, PropDef, RoomDef } from '../data/room';
import { asset } from '../ui/dom';

/** Block textures the game uses, with a plain color used when `npm run textures` has not been run. */
const BLOCKS: Record<string, string> = {
  stone_bricks: '#7b7b7b',
  mossy_stone_bricks: '#6f7a5e',
  cracked_stone_bricks: '#737373',
  oak_planks: '#a2834f',
  spruce_planks: '#73552f',
  dark_oak_planks: '#4a321b',
  bookshelf: '#6b4a2b',
  glass: '#c6e6f0',
  enchanting_table_side: '#3a1030',
  brewing_stand: '#7d7d7d',
  brewing_stand_base: '#6d6466',
  anvil: '#4a4a4a',
};

export const blockKey = (name: string) => `mc:${name}`;
export const PROP_TEXTURE: Record<PropDef['type'], string> = {
  enchanting_table: blockKey('enchanting_table_side'),
  brewing_stand: 'prop:brewing_stand',
  anvil: 'prop:anvil',
};
export const ROOM_TEXTURE = 'room';

const legendTexture = (e: LegendEntry) => (typeof e === 'string' ? e : e.texture);

/** Queues every block texture for loading and records which ones fail. */
export function preloadBlocks(scene: Phaser.Scene, missing: Set<string>): void {
  for (const name of Object.keys(BLOCKS)) {
    scene.load.image(blockKey(name), asset(`assets/mc/block/${name}.png`));
  }
  scene.load.on('loaderror', (file: Phaser.Loader.File) => missing.add(file.key));
}

/** Replaces textures that failed to load with flat colored tiles so the room still renders. */
export function createFallbacks(scene: Phaser.Scene, missing: Set<string>): void {
  for (const name of Object.keys(BLOCKS)) {
    const key = blockKey(name);
    if (!missing.has(key)) continue;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const tex = scene.textures.createCanvas(key, 16, 16);
    if (!tex) continue;
    tex.context.fillStyle = BLOCKS[name];
    tex.context.fillRect(0, 0, 16, 16);
    tex.refresh();
  }
  if (missing.size) {
    console.warn(
      `Craftside: ${missing.size} Minecraft textures are missing, showing plain colors instead. Run "npm run textures" (see README).`,
    );
  }
}

const source = (scene: Phaser.Scene, key: string) =>
  scene.textures.get(key).getSourceImage() as CanvasImageSource;

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number) {
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`Could not create texture ${key}`);
  tex.context.imageSmoothingEnabled = false;
  return tex;
}

/** Draws the whole tile grid into one texture (one draw call instead of hundreds of tiles). */
export function bakeRoom(scene: Phaser.Scene, room: RoomDef): void {
  const ts = room.tileSize;
  const width = room.tiles[0].length * ts;
  const tex = canvasTexture(scene, ROOM_TEXTURE, width, room.tiles.length * ts);
  const ctx = tex.context;

  room.tiles.forEach((line, row) => {
    [...line].forEach((ch, col) => {
      const entry = room.legend[ch];
      if (!entry) return;
      if (typeof entry !== 'string') {
        ctx.fillStyle = entry.backdrop;
        ctx.fillRect(col * ts, row * ts, ts, ts);
      }
      ctx.drawImage(source(scene, blockKey(legendTexture(entry))), col * ts, row * ts, ts, ts);
    });
  });

  // Darken the back wall so the player and props stand out.
  ctx.fillStyle = room.wallShade;
  ctx.fillRect(0, 0, width, room.floorRow * ts);
  tex.refresh();
}

/** Builds side-view prop sprites from the vanilla block textures. */
export function composeProps(scene: Phaser.Scene): void {
  // Brewing stand: the stand sprite on a 2px strip of its stone base.
  const brew = canvasTexture(scene, PROP_TEXTURE.brewing_stand, 16, 16);
  brew.context.drawImage(source(scene, blockKey('brewing_stand')), 0, 0);
  brew.context.drawImage(source(scene, blockKey('brewing_stand_base')), 1, 0, 14, 2, 1, 14, 14, 2);
  brew.refresh();

  // Anvil seen from its long side: top (16x6), neck (8x5), foot (10x1), base (12x4).
  const anvil = canvasTexture(scene, PROP_TEXTURE.anvil, 16, 16);
  const a = source(scene, blockKey('anvil'));
  const ctx = anvil.context;
  ctx.drawImage(a, 0, 0, 16, 6, 0, 0, 16, 6);
  ctx.drawImage(a, 4, 6, 8, 5, 4, 6, 8, 5);
  ctx.drawImage(a, 3, 11, 10, 1, 3, 11, 10, 1);
  ctx.drawImage(a, 2, 12, 12, 4, 2, 12, 12, 4);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'; // shadow under the top and the foot
  ctx.fillRect(0, 5, 16, 1);
  ctx.fillRect(2, 12, 12, 1);
  anvil.refresh();
}
