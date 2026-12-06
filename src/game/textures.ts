import type Phaser from 'phaser';
import type { LegendEntry, WorldDef } from '../data/world';
import { asset } from '../ui/dom';

export const layerKey = (id: string) => `layer:${id}`;
export const backdropKey = (id: string) => `backdrop:${id}`;
export const sheetKey = (id: string) => `sheet:${id}`;
export const portalFrameKey = (id: string) => `portal-frame:${id}`;
export const portalSwirlKey = (id: string) => `portal-swirl:${id}`;
export const portalBookKey = (id: string) => `portal-book:${id}`;
export const skyBodyKey = (id: 'sun' | 'moon') => `sky:${id}`;
export const GLOW_TEXTURE = 'glow';
/** A portal's light: the shared glow, or its own when its tint is set in world.json. */
export const glowKey = (id: string, own = false) => (own ? `glow:${id}` : GLOW_TEXTURE);
export const SPARK_TEXTURE = 'spark';

export interface TextureLoadState {
  missing: Set<string>;
}

/** Records files that fail to load (all of them are our own art; reported in the e2e state). */
export function trackLoadErrors(scene: Phaser.Scene, state: TextureLoadState): void {
  scene.load.on('loaderror', (file: Phaser.Loader.File) => state.missing.add(file.key));
}

/** Queues our own art (committed; the 2D world uses no Minecraft textures): backdrop, sun and moon, tilesets, portal and its book. */
export function preloadWorldArt(scene: Phaser.Scene, world: WorldDef): void {
  for (const b of world.backdrop) scene.load.image(backdropKey(b.id), asset(b.image));
  scene.load.image(skyBodyKey('sun'), asset(world.sky.sun));
  scene.load.image(skyBodyKey('moon'), asset(world.sky.moon));
  const size = world.tileSize;
  for (const [id, image] of Object.entries(world.sheets)) {
    scene.load.spritesheet(sheetKey(id), asset(image), { frameWidth: size, frameHeight: size });
  }
  for (const p of world.props) {
    scene.load.image(portalFrameKey(p.id), asset(p.frame));
    scene.load.spritesheet(portalSwirlKey(p.id), asset(p.swirl), { frameWidth: p.width * size, frameHeight: p.height * size });
    if (p.book) scene.load.image(portalBookKey(p.id), asset(p.book));
  }
}

/** A canvas texture for drawing pixel art into (no smoothing). */
export function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number) {
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`Could not create texture ${key}`);
  tex.context.imageSmoothingEnabled = false;
  return tex;
}

/** 4x4 ordered-dither thresholds (0..15): pixel-art gradients without smooth blending. */
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** The dither threshold at a pixel, in 0..1: a value v in 0..levels steps up where its fraction is above it. */
export const ditherAt = (x: number, y: number): number => (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

function drawTile(scene: Phaser.Scene, ctx: CanvasRenderingContext2D, entry: LegendEntry, x: number, y: number, ts: number) {
  const frame = scene.textures.getFrame(sheetKey(entry.sheet), entry.frame);
  if (!frame) return; // sheet failed to load (reported as missing)
  ctx.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, x, y, ts, ts);
}

/** Draws each layer's tile grid into one texture (one draw call per layer instead of hundreds of tiles). */
export function bakeLayers(scene: Phaser.Scene, world: WorldDef): void {
  const ts = world.tileSize;
  for (const layer of world.layers) {
    const tex = canvasTexture(scene, layerKey(layer.id), layer.tiles[0].length * ts, layer.tiles.length * ts);
    const ctx = tex.context;
    layer.tiles.forEach((line, row) => {
      [...line].forEach((ch, col) => {
        const entry = world.legend[ch];
        if (entry) drawTile(scene, ctx, entry, col * ts, row * ts, ts); // '.' stays empty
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
