// Typed access to world.json. Edit the JSON to change the world; this file only describes its shape.
import data from './world.json';

/** One frame of our own tileset (see sheets). */
export interface LegendEntry {
  sheet: string;
  frame: number;
}

export interface PortalDef {
  id: string;
  type: 'portal';
  /** Top-left tile of the portal's opening (inside the frame). */
  col: number;
  row: number;
  width: number;
  height: number;
  label: string;
  /** Our archway image: one tile larger than the opening on every side. */
  frame: string;
  /** Swirl animation: one row of frames, each the size of the opening. */
  swirl: string;
  /** Our enchanted book, floating over the archway (under the HTML "Lapis and Lore" sign). */
  book?: string;
  /** Coming soon: it does not open (a soft sound and a shaking sign instead). */
  soon?: boolean;
  /** Tint of the light around it and of its sparks (CSS colors); default: the portal tokens and purple. */
  glow?: string;
  sparks?: string[];
}

/** Anything that scrolls with parallax: scroll 1 moves with the player; below 1 is farther away, above 1 nearer. */
export interface ParallaxLayer {
  id: string;
  scroll: number;
}

/** A tile layer. */
export interface LayerDef extends ParallaxLayer {
  scroll: number;
  /** Darkens or hazes the layer's tiles (CSS color with alpha). */
  shade?: string;
  /** Tile rows using the legend; '.' is empty. */
  tiles: string[];
}

/** A painted background image (ours, in public/assets/background/), drawn behind the tile layers: it repeats sideways and scrolls at its factor; drift: px per second (off under reduced motion). */
export type BackdropDef = ParallaxLayer & { image: string; drift?: number };

export interface WorldDef {
  tileSize: number;
  floorRow: number;
  spawnCol: number;
  /** speed: world px per second (4 tiles/s); sprintFactor: speed (and walk animation, footstep) multiplier while sprinting. */
  player: { speed: number; sprintFactor: number };
  /** The world's last `tiles` fade into black; the player can walk `walkable` tiles into the fade. */
  endFade: { tiles: number; walkable: number };
  /** Our own 16px tilesets (one row of frames), by id: image path under public/. */
  sheets: Record<string, string>;
  legend: Record<string, LegendEntry>;
  backdrop: BackdropDef[];
  /** Our sun and moon images (they cross the sky by the time of day: src/data/sky.ts). */
  sky: { sun: string; moon: string };
  layers: LayerDef[];
  props: PortalDef[];
  /**
   * Behind the title screen the camera sits in the sky above the world and pans sideways (panSpeed, px/s);
   * after a character is chosen it glides down to them in glideMs (a cut under reduced motion).
   */
  menu: { panSpeed: number; glideMs: number };
}

export const WORLD = data as WorldDef;

export function layer(world: WorldDef, id: string): LayerDef {
  const found = world.layers.find((l) => l.id === id);
  if (!found) throw new Error(`world.json: no "${id}" layer`);
  return found;
}

/** Size of the main layer: the ground the player walks on. */
export const worldSize = (world: WorldDef) => {
  const tiles = layer(world, 'main').tiles;
  return { width: tiles[0].length * world.tileSize, height: tiles.length * world.tileSize };
};
