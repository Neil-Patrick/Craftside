// The 2D world's sky through the day (Philippine time, the same clock as the island: src/time.ts).
// Blended between keyframes like the island's lighting (src/data/island.ts timeOfDay): the key times
// match the island's, so both worlds reach dawn, day, dusk and night together.
// The painted backdrop (world.json) is a sunset palette; tints multiply it (white = as painted) and `lift`
// raises its darker colors toward another first (a screen blend; black = none): white clouds and hazy
// mountains by day. A lifted layer is redrawn on the CPU when its lift changes: keep lifts to a few layers.

/** Backdrop or tile layer ids (world.json) that the sky tints. */
export const SKY_TINTED = ['clouds', 'mountains-far', 'mountain', 'hills', 'deco', 'main'] as const;
export type SkyTinted = (typeof SKY_TINTED)[number];

export interface SkyKey {
  /** Minutes since midnight. */
  at: number;
  /** Sky gradient: at the top (gradient.topY), the middle, and the horizon (above the top: see gradient.zenith). */
  top: string;
  middle: string;
  horizon: string;
  /** Multiplied into each layer (white: as painted). */
  tint: Record<SkyTinted, string>;
  /** Mixed into each layer's darker colors (missing: black, none). */
  lift?: Partial<Record<SkyTinted, string>>;
  /** Star field opacity (0..1). */
  stars: number;
  /** Lantern glow strength (0..1). */
  lanterns: number;
}

const NIGHT = {
  top: '#07081a',
  middle: '#10132e',
  horizon: '#262a52',
  tint: { clouds: '#3c4070', 'mountains-far': '#5a5f98', mountain: '#4e5490', hills: '#474c82', deco: '#7c80b0', main: '#7c80b0' },
  stars: 1,
  lanterns: 1,
} as const;

const DAY = {
  top: '#3f86d6',
  middle: '#7dbcef',
  horizon: '#cbe7f7',
  tint: { clouds: '#ffffff', 'mountains-far': '#c8d6ff', mountain: '#dce6ff', hills: '#f2f6ff', deco: '#ffffff', main: '#ffffff' },
  lift: { clouds: '#d4dcec', 'mountains-far': '#3a4a78', mountain: '#1c2444' },
  stars: 0,
  lanterns: 0,
} as const;

/** Gold hour: as painted (the backdrop art is a sunset). */
const GOLD = {
  tint: { clouds: '#ffffff', 'mountains-far': '#ffffff', mountain: '#ffffff', hills: '#ffffff', deco: '#fff2e2', main: '#fff2e2' },
  stars: 0,
} as const;

export const SKY = {
  keys: [
    { at: 0, ...NIGHT },
    { at: 5 * 60, ...NIGHT },
    {
      at: 5 * 60 + 35,
      top: '#0c0d28',
      middle: '#221f48',
      horizon: '#4a3a6a',
      tint: { clouds: '#504a80', 'mountains-far': '#6a6498', mountain: '#5e5890', hills: '#545084', deco: '#8a84b0', main: '#8a84b0' },
      stars: 0.75,
      lanterns: 0.9,
    },
    {
      at: 5 * 60 + 50,
      top: '#1d2150',
      middle: '#5e4a7a',
      horizon: '#d8846a',
      tint: { clouds: '#a07a9a', 'mountains-far': '#9a88b0', mountain: '#8a7aa6', hills: '#7c6e98', deco: '#b4a0b8', main: '#b4a0b8' },
      stars: 0.35,
      lanterns: 0.8,
    },
    { at: 6 * 60 + 20, top: '#4c6cb4', middle: '#e3a48c', horizon: '#ffd49a', ...GOLD, lanterns: 0.4 },
    { at: 7 * 60 + 15, ...DAY },
    { at: 16 * 60 + 45, ...DAY },
    { at: 17 * 60 + 45, top: '#2e2f6a', middle: '#d9806a', horizon: '#ffd08a', ...GOLD, lanterns: 0.4 },
    {
      at: 18 * 60 + 10,
      top: '#17173e',
      middle: '#56386a',
      horizon: '#c86a5a',
      tint: { clouds: '#9a7090', 'mountains-far': '#9480a8', mountain: '#8474a0', hills: '#766892', deco: '#ac98b4', main: '#ac98b4' },
      stars: 0.35,
      lanterns: 0.8,
    },
    {
      at: 18 * 60 + 30,
      top: '#0c0d28',
      middle: '#1e1c44',
      horizon: '#423666',
      tint: { clouds: '#4a4680', 'mountains-far': '#625e98', mountain: '#56528e', hills: '#4e4a84', deco: '#8480b0', main: '#8480b0' },
      stars: 0.75,
      lanterns: 0.95,
    },
    { at: 19 * 60 + 15, ...NIGHT },
  ] as readonly SkyKey[],

  /**
   * Gradient rows in world px (the ground line is y = 112); `levels`: color steps per half, dithered between.
   * Above topY (the sky over the world: the title screen's view, the glide down) it darkens on up to the
   * zenith: the key's top color mixed `share` of the way toward `color`, in `upperLevels` steps.
   */
  gradient: { topY: 0, middleY: 52, horizonY: 100, levels: 5, upperLevels: 6, zenith: { color: '#02030c', share: 0.5 } },

  /**
   * The sun by day and the moon by night cross the view on an arc (x: share of the view width, y: world px
   * of their center). At rise and set they sit below the hills; they pass behind the clouds and mountains.
   * `scroll`: they move this much with the camera up and down (far away: from the sky above the world they
   * show lower in the view, and sink slowly while the camera glides down).
   */
  arc: { fromX: 0.06, toX: 0.94, horizonY: 128, peakY: 30, scroll: 0.2 },
  sun: { rise: 5 * 60 + 40, set: 18 * 60 + 20 },
  moon: { rise: 18 * 60 + 15, set: 5 * 60 + 45 },

  /**
   * Seeded star field (a repeating tile, fixed sideways like the sky), from the top of the sky over the world
   * down to bottomY; `twinkle` of them twinkle (half over the world, half above it), `period` ms per twinkle
   * (still under reduced motion). Stars fade toward the horizon (`horizonAlpha`).
   */
  stars: { seed: 11, tile: 128, small: 46, big: 4, twinkle: 12, period: 2600, bottomY: 104, horizonAlpha: 0.25 },

  /** A warm glow around every lantern head (this tile in the deco layer), as strong as the key's `lanterns`. */
  lanternGlow: { layer: 'deco', sheet: 'ground', frame: 11, color: 'rgba(255, 190, 96, 0.55)', size: 40 },
};
