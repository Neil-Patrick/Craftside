import type Phaser from 'phaser';
import type { LegendEntry, PropDef, RoomDef } from '../data/room';
import { asset } from '../ui/dom';

/**
 * Minecraft textures the game uses (paths under public/assets/mc/, without .png), each with a
 * plain color used when `npm run textures` has not been run. Glyphs come from the manifest.
 */
const MC_TEXTURES: Record<string, { color: string; w?: number; h?: number }> = {
  'block/stone_bricks': { color: '#7b7b7b' },
  'block/mossy_stone_bricks': { color: '#6f7a5e' },
  'block/cracked_stone_bricks': { color: '#737373' },
  'block/oak_planks': { color: '#a2834f' },
  'block/spruce_planks': { color: '#73552f' },
  'block/dark_oak_planks': { color: '#4a321b' },
  'block/bookshelf': { color: '#6b4a2b' },
  'block/glass': { color: '#c6e6f0' },
  'block/enchanting_table_side': { color: '#3a1030' },
  'block/brewing_stand': { color: '#7d7d7d' },
  'block/brewing_stand_base': { color: '#6d6466' },
  'block/anvil': { color: '#4a4a4a' },
  'block/oak_door_top': { color: '#a2834f' },
  'block/oak_door_bottom': { color: '#8a6e40' },
  'entity/enchanting_table_book': { color: '#8a5a2b', w: 64, h: 32 },
};

const MANIFEST_KEY = 'mc:manifest';
const GLYPH_PREFIX = 'particle/sga_';

export const mcKey = (path: string) => `mc:${path}`;
export const blockKey = (name: string) => mcKey(`block/${name}`);
export const PROP_TEXTURE: Record<PropDef['type'], string> = {
  door: 'prop:door',
  enchanting_table: blockKey('enchanting_table_side'),
  brewing_stand: 'prop:brewing_stand',
  anvil: 'prop:anvil',
};
export const ROOM_TEXTURE = 'room';
export const BOOK_TEXTURE = 'prop:book';
/** Door frames: 0 closed, 1 open (dark doorway). */
export const DOOR_FRAME = { closed: 0, open: 1 } as const;
export const GLYPH_TEXTURE = 'glyphs';
export const GLOW_TEXTURE = 'glow';

const legendTexture = (e: LegendEntry) => (typeof e === 'string' ? e : e.texture);

export interface TextureLoadState {
  missing: Set<string>;
  glyphPaths: string[];
}

/** Queues the Minecraft textures (and the glyphs listed in the manifest) and records failures. */
export function preloadTextures(scene: Phaser.Scene, state: TextureLoadState): void {
  for (const path of Object.keys(MC_TEXTURES)) scene.load.image(mcKey(path), asset(`assets/mc/${path}.png`));
  scene.load.json(MANIFEST_KEY, asset('assets/mc/manifest.json'));
  scene.load.on(`filecomplete-json-${MANIFEST_KEY}`, (_key: string, _type: string, data: { files?: string[] }) => {
    state.glyphPaths = (data.files ?? []).filter((f) => f.startsWith(GLYPH_PREFIX));
    for (const path of state.glyphPaths) scene.load.image(mcKey(path), asset(`assets/mc/${path}.png`));
  });
  scene.load.on('loaderror', (file: Phaser.Loader.File) => state.missing.add(file.key));
}

/** Replaces textures that failed to load with flat colored tiles so the room still renders. */
export function createFallbacks(scene: Phaser.Scene, missing: Set<string>): void {
  for (const [path, { color, w = 16, h = 16 }] of Object.entries(MC_TEXTURES)) {
    const key = mcKey(path);
    if (!missing.has(key)) continue;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const tex = scene.textures.createCanvas(key, w, h);
    if (!tex) continue;
    tex.context.fillStyle = color;
    tex.context.fillRect(0, 0, w, h);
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
export function composeProps(scene: Phaser.Scene, doorwayColor: string): void {
  // Door, two blocks tall: frame 0 closed (top + bottom texture), frame 1 open (doorway, door edge on the hinge side).
  const door = canvasTexture(scene, PROP_TEXTURE.door, 32, 32);
  const dctx = door.context;
  dctx.drawImage(source(scene, blockKey('oak_door_top')), 0, 0);
  dctx.drawImage(source(scene, blockKey('oak_door_bottom')), 0, 16);
  dctx.fillStyle = doorwayColor;
  dctx.fillRect(16, 0, 16, 32);
  dctx.drawImage(source(scene, blockKey('oak_door_top')), 0, 0, 3, 16, 16, 0, 3, 16);
  dctx.drawImage(source(scene, blockKey('oak_door_bottom')), 0, 0, 3, 16, 16, 16, 3, 16);
  door.refresh();
  door.add(DOOR_FRAME.closed, 0, 0, 0, 16, 32);
  door.add(DOOR_FRAME.open, 0, 16, 0, 16, 32);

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

/**
 * Side-view book frames from the book model texture (64x32 UV map): 0 closed, 1 half open, 2 open.
 * Covers are 6x10 at (0,0) and (16,0), the spine 2x10 at (12,0), pages 5x8 at (1,11) and (13,11).
 */
export const BOOK_FRAME = { width: 14, height: 10, closed: 0, open: 2 } as const;

export function composeBook(scene: Phaser.Scene): void {
  const { width: w, height: h } = BOOK_FRAME;
  const tex = canvasTexture(scene, BOOK_TEXTURE, w * 3, h);
  const src = source(scene, mcKey('entity/enchanting_table_book'));
  const ctx = tex.context;
  // 0: closed, front cover facing us
  ctx.drawImage(src, 0, 0, 6, 10, 4, 0, 6, 10);
  // 1: half open, narrowed covers with pages showing
  ctx.drawImage(src, 0, 0, 6, 10, w + 2, 0, 4, 10);
  ctx.drawImage(src, 16, 0, 6, 10, w + 8, 0, 4, 10);
  ctx.drawImage(src, 1, 11, 5, 8, w + 4, 1, 3, 8);
  ctx.drawImage(src, 13, 11, 5, 8, w + 7, 1, 3, 8);
  // 2: open, covers behind two full pages
  ctx.drawImage(src, 0, 0, 6, 10, w * 2, 0, 6, 10);
  ctx.drawImage(src, 12, 0, 2, 10, w * 2 + 6, 0, 2, 10);
  ctx.drawImage(src, 16, 0, 6, 10, w * 2 + 8, 0, 6, 10);
  ctx.drawImage(src, 1, 11, 5, 8, w * 2 + 1, 1, 5, 8);
  ctx.drawImage(src, 13, 11, 5, 8, w * 2 + 8, 1, 5, 8);
  tex.refresh();
  for (let i = 0; i < 3; i++) tex.add(i, 0, i * w, 0, w, h);
}

/** Packs the glyph particles into one texture with frames g0, g1, ... so one emitter can use them all. */
export function composeGlyphs(scene: Phaser.Scene, state: TextureLoadState): string[] {
  const loaded = state.glyphPaths.filter((p) => !state.missing.has(mcKey(p)) && scene.textures.exists(mcKey(p)));
  const count = Math.max(1, loaded.length);
  const tex = canvasTexture(scene, GLYPH_TEXTURE, count * 8, 8);
  if (loaded.length === 0) {
    tex.context.fillStyle = '#ffffff'; // fallback: a small square
    tex.context.fillRect(2, 2, 4, 4);
  }
  loaded.forEach((p, i) => tex.context.drawImage(source(scene, mcKey(p)), i * 8, 0));
  tex.refresh();
  const frames: string[] = [];
  for (let i = 0; i < count; i++) {
    tex.add(`g${i}`, 0, i * 8, 0, 8, 8);
    frames.push(`g${i}`);
  }
  return frames;
}

/** Soft round glow, drawn additively behind the enchanting table. */
export function composeGlow(scene: Phaser.Scene, color: string): void {
  const size = 48;
  const tex = canvasTexture(scene, GLOW_TEXTURE, size, size);
  const g = tex.context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  tex.context.fillStyle = g;
  tex.context.fillRect(0, 0, size, size);
  tex.refresh();
}
