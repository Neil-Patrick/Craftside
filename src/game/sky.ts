import Phaser from 'phaser';
import { SKY, SKY_TINTED, type SkyKey } from '../data/sky';
import type { WorldDef } from '../data/world';
import { clockMinutes, keyframesAt, phaseAt, type DayPhase } from '../time';
import { canvasTexture, composeGlow, ditherAt, skyBodyKey } from './textures';

/** The clock is read this often; the sky changes when the minute does (like the island). */
const CLOCK_CHECK_MS = 5000;
const GRADIENT_TEXTURE = 'sky:gradient';
const STARS_TEXTURE = 'sky:stars';
const LANTERN_TEXTURE = 'sky:lantern-glow';
/** Width of the gradient texture: one dither tile; it repeats sideways. */
const DITHER_W = 4;

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const mix = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
const pack = (c: Rgb) => (c[0] << 16) | (c[1] << 8) | c[2];

/** A keyframe with its colors parsed once. */
interface Key {
  at: number;
  top: Rgb;
  middle: Rgb;
  horizon: Rgb;
  tint: Rgb[];
  lift: Rgb[];
  stars: number;
  lanterns: number;
}
const KEYS: Key[] = SKY.keys.map((k: SkyKey) => ({
  at: k.at,
  top: rgb(k.top),
  middle: rgb(k.middle),
  horizon: rgb(k.horizon),
  tint: SKY_TINTED.map((id) => rgb(k.tint[id])),
  lift: SKY_TINTED.map((id) => rgb(k.lift?.[id] ?? '#000000')),
  stars: k.stars,
  lanterns: k.lanterns,
}));

/** Small seeded random source (mulberry32), so the stars are the same on every visit. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Tintable = Phaser.GameObjects.TileSprite | Phaser.GameObjects.Image;

/** A layer's art with `lift` applied (screen blend), in its own canvas, redrawn when the lift color changes. */
interface Lifted {
  tex: Phaser.Textures.CanvasTexture;
  source: CanvasImageSource;
  color: number;
}

interface Body {
  img: Phaser.GameObjects.Image;
  rise: number;
  set: number;
}

interface Twinkle {
  star: Phaser.GameObjects.Rectangle;
  /** Share of the view width. */
  fx: number;
  /** Share of its band's height: over the world (`above` false) or the sky above it. */
  fy: number;
  above: boolean;
  phase: number;
}

const ZENITH = rgb(SKY.gradient.zenith.color);

/**
 * The sky behind the painted backdrop, by the time of day (src/data/sky.ts): a dithered gradient (on up to a
 * darker zenith above the world: tall screens, the title screen's view), stars, the sun or moon on an arc, tints on the backdrop and tile
 * layers, and a glow around the lanterns at night. Textures are redrawn only when the minute changes.
 */
export class Sky {
  private readonly gradientTex: Phaser.Textures.CanvasTexture;
  private pixels: ImageData;
  private readonly gradient: Phaser.GameObjects.TileSprite;
  /** World y of the sky's top (the top of the view above the world), and of the camera's top over the world. */
  private skyTop = 0;
  private worldTop = 0;
  private readonly stars: Phaser.GameObjects.TileSprite;
  private readonly twinkles: Twinkle[] = [];
  private readonly sun: Body;
  private readonly moon: Body;
  private readonly glows: Phaser.GameObjects.Image[] = [];
  private readonly tinted: (Tintable | undefined)[];
  private readonly lifted: (Lifted | undefined)[];
  private readonly height: number;
  private viewWidth = 1;
  private minutes = -1;
  private sinceCheck = 0;
  private starLevel = 0;
  private phase: DayPhase = 'night';
  private topHex = '#000000';
  // The blended colors (reused: no allocations when the minute changes).
  private readonly top: Rgb = [0, 0, 0];
  private readonly middle: Rgb = [0, 0, 0];
  private readonly horizon: Rgb = [0, 0, 0];
  private readonly zenith: Rgb = [0, 0, 0];
  private readonly tint: Rgb[] = SKY_TINTED.map(() => [255, 255, 255] as Rgb);
  private readonly lift: Rgb[] = SKY_TINTED.map(() => [0, 0, 0] as Rgb);

  /**
   * depth: the sky's place behind the backdrop (it uses depth .. depth + 3); tinted: objects by backdrop or tile
   * layer id; glowDepth: the lantern glow (behind the player).
   */
  constructor(
    private readonly scene: Phaser.Scene,
    world: WorldDef,
    worldHeight: number,
    depth: number,
    tinted: ReadonlyMap<string, Tintable>,
    glowDepth: number,
  ) {
    this.height = worldHeight;
    this.tinted = SKY_TINTED.map((id) => tinted.get(id));
    // Layers that some key lifts draw from a copy of their art (Phaser's two-color tint mode is not reliable).
    this.lifted = this.tinted.map((obj, n) => {
      if (!obj || !KEYS.some((k) => pack(k.lift[n]) !== 0)) return undefined;
      const src = obj.texture;
      const source = src.getSourceImage() as CanvasImageSource;
      const tex = canvasTexture(scene, `sky-lift:${SKY_TINTED[n]}`, src.source[0].width, src.source[0].height);
      obj.setTexture(tex.key);
      return { tex, source, color: -1 };
    });

    // Gradient: one dither tile wide, from the sky's top down to the world's bottom (resized in layout),
    // repeated sideways; fixed sideways like the old sky.
    this.gradientTex = canvasTexture(scene, GRADIENT_TEXTURE, DITHER_W, worldHeight);
    this.pixels = this.gradientTex.context.createImageData(DITHER_W, worldHeight);
    this.gradient = scene.add.tileSprite(0, 0, 1, worldHeight, GRADIENT_TEXTURE).setOrigin(0, 0).setScrollFactor(0, 1).setDepth(depth);

    this.drawStars();
    this.stars = scene.add.tileSprite(0, 0, 1, 1, STARS_TEXTURE).setOrigin(0, 0).setScrollFactor(0, 1).setDepth(depth + 1);
    const rnd = random(SKY.stars.seed + 1);
    for (let i = 0; i < SKY.stars.twinkle; i++) {
      const star = scene.add.rectangle(0, 0, 1, 1, 0xffffff).setOrigin(0, 0).setScrollFactor(0, 1).setDepth(depth + 1);
      this.twinkles.push({ star, fy: rnd(), fx: rnd(), above: i % 2 === 1, phase: rnd() * Math.PI * 2 });
    }

    const body = (id: 'sun' | 'moon', d: number): Body => ({
      img: scene.add.image(0, 0, skyBodyKey(id)).setScrollFactor(0, SKY.arc.scroll).setDepth(d),
      ...SKY[id],
    });
    this.moon = body('moon', depth + 2);
    this.sun = body('sun', depth + 3);

    this.addLanternGlows(world, glowDepth);
    this.apply(clockMinutes());
  }

  /**
   * Sizes everything to the view: its width, the top of the sky (the highest the camera goes: one view above
   * the world, the title screen's view) and the camera's top while it is over the world.
   */
  layout(viewWidth: number, skyTop: number, worldTop: number): void {
    this.viewWidth = viewWidth;
    this.worldTop = worldTop;
    const top = Math.min(skyTop, SKY.gradient.topY);
    if (top !== this.skyTop) {
      this.skyTop = top;
      const h = this.height - top;
      this.gradientTex.setSize(DITHER_W, h);
      this.pixels = this.gradientTex.context.createImageData(DITHER_W, h);
      this.drawGradient();
    }
    this.gradient.y = top;
    this.gradient.setSize(viewWidth, this.height - top);
    // The star tile stays anchored to world y = 0, from the top of the sky down to near the horizon.
    this.stars.y = top;
    this.stars.setSize(viewWidth, Math.max(1, SKY.stars.bottomY - top));
    this.stars.tilePositionY = top;
    const low = SKY.stars.bottomY - 30;
    for (const t of this.twinkles) {
      t.star.x = Math.floor(t.fx * viewWidth);
      t.star.y = t.above ? Math.floor(top + 4 + t.fy * Math.max(0, -top - 8)) : Math.floor(4 + t.fy * low);
    }
    this.placeBodies();
  }

  /** Reads the clock every few seconds; twinkles a few stars (held still under reduced motion). */
  update(time: number, delta: number, reduced: boolean): void {
    this.sinceCheck += delta;
    if (this.sinceCheck >= CLOCK_CHECK_MS) {
      this.sinceCheck = 0;
      const now = clockMinutes();
      if (now !== this.minutes) this.apply(now);
    }
    if (this.starLevel <= 0) return;
    const w = (Math.PI * 2) / SKY.stars.period;
    for (const t of this.twinkles) {
      const k = reduced ? 0.8 : 0.55 + 0.45 * Math.sin(time * w + t.phase);
      t.star.setAlpha(this.starLevel * k);
    }
  }

  /** Sets everything for a minute of the day: gradient, stars, sun and moon, tints, lantern glow. */
  private apply(minutes: number): void {
    this.minutes = minutes;
    this.phase = phaseAt(minutes);
    const { a, b, t } = keyframesAt(KEYS, minutes);
    for (let i = 0; i < 3; i++) {
      this.top[i] = mix(a.top[i], b.top[i], t);
      this.middle[i] = mix(a.middle[i], b.middle[i], t);
      this.horizon[i] = mix(a.horizon[i], b.horizon[i], t);
      this.zenith[i] = mix(this.top[i], ZENITH[i], SKY.gradient.zenith.share);
    }
    this.tint.forEach((c, n) => {
      const lift = this.lift[n];
      for (let i = 0; i < 3; i++) {
        c[i] = mix(a.tint[n][i], b.tint[n][i], t);
        lift[i] = mix(a.lift[n][i], b.lift[n][i], t);
      }
      this.tinted[n]?.setTint(pack(c));
      this.drawLifted(n, pack(lift));
    });
    this.topHex = `#${pack(this.top).toString(16).padStart(6, '0')}`;
    this.drawGradient();

    this.starLevel = a.stars + (b.stars - a.stars) * t;
    const s = this.starLevel;
    const low = s * SKY.stars.horizonAlpha;
    this.stars.setVisible(s > 0).setAlpha(s, s, low, low);
    for (const tw of this.twinkles) tw.star.setVisible(s > 0).setAlpha(s * 0.8);

    const glow = a.lanterns + (b.lanterns - a.lanterns) * t;
    for (const g of this.glows) g.setVisible(glow > 0.01).setAlpha(glow);
    this.placeBodies();
  }

  /** Screen blend, c + lift * (1 - c): darker colors rise toward the lift color (black: as painted). */
  private drawLifted(n: number, color: number): void {
    const art = this.lifted[n];
    if (!art || art.color === color) return;
    art.color = color;
    const ctx = art.tex.context;
    const { width, height } = art.tex;
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(art.source, 0, 0);
    if (color !== 0) {
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'destination-in'; // back to the art's own shape
      ctx.drawImage(art.source, 0, 0);
    }
    ctx.globalCompositeOperation = 'source-over';
    art.tex.refresh();
  }

  /**
   * Zenith to top (above the world), top to middle to horizon, in `levels` steps per part with ordered
   * dithering between them. Rows start at the sky's top (world y skyTop).
   */
  private drawGradient(): void {
    const { topY, middleY, horizonY, levels, upperLevels } = SKY.gradient;
    const data = this.pixels.data;
    const top = this.skyTop;
    for (let y = top; y < this.height; y++) {
      const zone = y < topY ? 0 : y < middleY ? 1 : 2;
      const from = zone === 0 ? this.zenith : zone === 1 ? this.top : this.middle;
      const to = zone === 0 ? this.top : zone === 1 ? this.middle : this.horizon;
      const start = zone === 0 ? top : zone === 1 ? topY : middleY;
      const span = Math.max(1, zone === 0 ? topY - top : zone === 1 ? middleY - topY : horizonY - middleY);
      const n = zone === 0 ? upperLevels : levels;
      const s = Math.min(1, Math.max(0, (y - start) / span));
      for (let x = 0; x < DITHER_W; x++) {
        const step = Math.min(n, Math.floor(s * n + ditherAt(x, y))) / n;
        const i = ((y - top) * DITHER_W + x) * 4;
        data[i] = mix(from[0], to[0], step);
        data[i + 1] = mix(from[1], to[1], step);
        data[i + 2] = mix(from[2], to[2], step);
        data[i + 3] = 255;
      }
    }
    this.gradientTex.context.putImageData(this.pixels, 0, 0);
    this.gradientTex.refresh();
  }

  /** Seeded tile of 1-px stars and a few 2-px ones, in slightly different whites. */
  private drawStars(): void {
    const { tile, seed, small, big } = SKY.stars;
    const tex = canvasTexture(this.scene, STARS_TEXTURE, tile, tile);
    const ctx = tex.context;
    const rnd = random(seed);
    const tones = ['255, 255, 255', '220, 228, 255', '255, 240, 208'];
    for (let i = 0; i < small + big; i++) {
      const size = i < small ? 1 : 2;
      ctx.fillStyle = `rgba(${tones[Math.floor(rnd() * tones.length)]}, ${(0.45 + rnd() * 0.55).toFixed(2)})`;
      ctx.fillRect(Math.floor(rnd() * (tile - 1)), Math.floor(rnd() * (tile - 1)), size, size);
    }
    tex.refresh();
  }

  /** Sun by day, moon by night, on the arc: below the hills at rise and set, highest halfway. */
  private placeBodies(): void {
    this.placeBody(this.sun);
    this.placeBody(this.moon);
  }

  private placeBody(body: Body): void {
    const length = (body.set - body.rise + 1440) % 1440;
    const p = ((this.minutes - body.rise + 1440) % 1440) / length;
    const up = this.minutes >= 0 && p > 0 && p < 1;
    body.img.setVisible(up);
    if (!up) return;
    const { fromX, toX, horizonY, peakY, scroll } = SKY.arc;
    body.img.x = Math.round(this.viewWidth * (fromX + (toX - fromX) * p));
    // With the camera over the world, on the arc as if it moved with the camera (its scroll factor is lower).
    const y = horizonY - Math.sin(Math.PI * p) * (horizonY - peakY);
    body.img.y = Math.round(y - (1 - scroll) * this.worldTop);
  }

  /** A warm additive glow on every lantern head (the tile named in SKY.lanternGlow) in its layer. */
  private addLanternGlows(world: WorldDef, depth: number): void {
    const { layer: id, sheet, frame, color, size } = SKY.lanternGlow;
    const layer = world.layers.find((l) => l.id === id);
    if (!layer) return;
    composeGlow(this.scene, color, LANTERN_TEXTURE, size);
    const ts = world.tileSize;
    layer.tiles.forEach((line, row) => {
      [...line].forEach((ch, col) => {
        const entry = world.legend[ch];
        if (entry?.sheet !== sheet || entry.frame !== frame) return;
        const glow = this.scene.add
          .image(col * ts + ts / 2, row * ts + ts / 2, LANTERN_TEXTURE)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(depth);
        this.glows.push(glow);
      });
    });
  }

  debugState() {
    // y: on the arc in world px, as seen with the camera over the world.
    const body = ({ img }: Body) => ({ visible: img.visible, x: img.x, y: Math.round(img.y + (1 - SKY.arc.scroll) * this.worldTop) });
    return {
      phase: this.phase,
      minutes: this.minutes,
      top: this.topHex,
      stars: Math.round(this.starLevel * 100) / 100,
      sun: body(this.sun),
      moon: body(this.moon),
      lanterns: this.glows.length && this.glows[0].visible ? Math.round(this.glows[0].alpha * 100) / 100 : 0,
    };
  }
}
