import type Phaser from 'phaser';
import type { LayerDef, LegendEntry, WorldDef } from '../data/world';
import { asset } from '../ui/dom';

/**
 * Minecraft textures the game uses (paths under public/assets/mc/, without .png), each with a
 * plain color used when `npm run textures` has not been run. `frames`: a vertical animation strip.
 */
const MC_TEXTURES: Record<string, { color: string; frames?: boolean }> = {
  'block/grass_block_side': { color: '#6d9b3a' },
  'block/dirt': { color: '#866043' },
  'block/stone': { color: '#7d7d7d' },
  'block/obsidian': { color: '#140f20' },
  'block/nether_portal': { color: '#7a2fd0', frames: true },
  'block/oak_log': { color: '#6b5332' },
  'block/oak_leaves': { color: '#9a9a9a' },
  'block/short_grass': { color: '#8a8a8a' },
  'block/tall_grass_bottom': { color: '#8a8a8a' },
  'block/tall_grass_top': { color: '#8a8a8a' },
  'block/poppy': { color: '#c42a1c' },
  'block/dandelion': { color: '#f2d21b' },
};

export const mcKey = (path: string) => `mc:${path}`;
export const blockKey = (name: string) => mcKey(`block/${name}`);
export const PORTAL_TEXTURE = blockKey('nether_portal');
export const layerKey = (id: LayerDef['id']) => `layer:${id}`;
export const SKY_TEXTURE = 'sky';
export const GLOW_TEXTURE = 'glow';
export const SPARK_TEXTURE = 'spark';

export interface TextureLoadState {
  missing: Set<string>;
}

/** Queues the Minecraft textures and records failures. */
export function preloadTextures(scene: Phaser.Scene, state: TextureLoadState): void {
  for (const [path, { frames }] of Object.entries(MC_TEXTURES)) {
    const url = asset(`assets/mc/${path}.png`);
    if (frames) scene.load.spritesheet(mcKey(path), url, { frameWidth: 16, frameHeight: 16 });
    else scene.load.image(mcKey(path), url);
  }
  scene.load.on('loaderror', (file: Phaser.Loader.File) => state.missing.add(file.key));
}

/** Replaces textures that failed to load with flat colored tiles so the world still renders. */
export function createFallbacks(scene: Phaser.Scene, missing: Set<string>): void {
  for (const [path, { color }] of Object.entries(MC_TEXTURES)) {
    const key = mcKey(path);
    if (!missing.has(key)) continue;
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const tex = canvasTexture(scene, key, 16, 16);
    tex.context.fillStyle = color;
    tex.context.fillRect(0, 0, 16, 16);
    tex.refresh();
  }
  if (missing.size) {
    console.warn(
      `Craftside: ${missing.size} Minecraft textures are missing, showing plain colors instead. Run "npm run textures" (see README).`,
    );
  }
}

const source = (scene: Phaser.Scene, key: string) => scene.textures.get(key).getSourceImage() as CanvasImageSource;

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number) {
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`Could not create texture ${key}`);
  tex.context.imageSmoothingEnabled = false;
  return tex;
}

/** A 16x16 block texture multiplied by a color, keeping its transparency (Minecraft's biome tint). */
function tinted(scene: Phaser.Scene, texture: string, color: string, cache: Map<string, HTMLCanvasElement>) {
  const id = `${texture}|${color}`;
  let canvas = cache.get(id);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source(scene, blockKey(texture)), 0, 0, 16, 16);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 16, 16);
    ctx.globalCompositeOperation = 'destination-in'; // restore the texture's transparent pixels
    ctx.drawImage(source(scene, blockKey(texture)), 0, 0, 16, 16);
    cache.set(id, canvas);
  }
  return canvas;
}

function drawTile(
  scene: Phaser.Scene,
  ctx: CanvasRenderingContext2D,
  entry: LegendEntry,
  x: number,
  y: number,
  ts: number,
  cache: Map<string, HTMLCanvasElement>,
) {
  if (typeof entry === 'string') {
    ctx.drawImage(source(scene, blockKey(entry)), x, y, ts, ts);
  } else if ('color' in entry) {
    ctx.fillStyle = entry.color;
    ctx.fillRect(x, y, ts, ts);
  } else {
    const img = entry.tint ? tinted(scene, entry.texture, entry.tint, cache) : source(scene, blockKey(entry.texture));
    ctx.drawImage(img, x, y, ts, ts);
  }
}

/** Draws each layer's tile grid into one texture (one draw call per layer instead of hundreds of tiles). */
export function bakeLayers(scene: Phaser.Scene, world: WorldDef): void {
  const ts = world.tileSize;
  const cache = new Map<string, HTMLCanvasElement>();
  for (const layer of world.layers) {
    const tex = canvasTexture(scene, layerKey(layer.id), layer.tiles[0].length * ts, layer.tiles.length * ts);
    const ctx = tex.context;
    layer.tiles.forEach((line, row) => {
      [...line].forEach((ch, col) => {
        const entry = world.legend[ch];
        if (entry) drawTile(scene, ctx, entry, col * ts, row * ts, ts, cache); // '.' stays empty
      });
    });
    if (layer.shade) {
      // Haze only the drawn tiles, so empty cells stay see-through.
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = layer.shade;
      ctx.fillRect(0, 0, tex.width, tex.height);
      ctx.globalCompositeOperation = 'source-over';
    }
    tex.refresh();
  }
}

/** Vertical sky gradient, 1px wide; stretched to the screen behind everything. */
export function composeSky(scene: Phaser.Scene, top: string, bottom: string, height: number): void {
  const tex = canvasTexture(scene, SKY_TEXTURE, 1, height);
  const g = tex.context.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  tex.context.fillStyle = g;
  tex.context.fillRect(0, 0, 1, height);
  tex.refresh();
}

/** Soft round glow, drawn additively (behind the portal). */
export function composeGlow(scene: Phaser.Scene, color: string, key = GLOW_TEXTURE, size = 64): void {
  const tex = canvasTexture(scene, key, size, size);
  const g = tex.context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  tex.context.fillStyle = g;
  tex.context.fillRect(0, 0, size, size);
  tex.refresh();
}

/** A 2x2 white square for particles (tinted per emitter). */
export function composeSpark(scene: Phaser.Scene): void {
  const tex = canvasTexture(scene, SPARK_TEXTURE, 2, 2);
  tex.context.fillStyle = '#ffffff';
  tex.context.fillRect(0, 0, 2, 2);
  tex.refresh();
}
