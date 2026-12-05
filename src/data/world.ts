// Typed access to world.json. Edit the JSON to change the world; this file only describes its shape.
import data from './world.json';

/** A texture name, a tinted texture (grayscale grass and leaves), or a plain color block (clouds). */
export type LegendEntry = string | { texture: string; tint?: string } | { color: string };

export interface PortalDef {
  id: string;
  type: 'portal';
  /** Top-left tile of the portal's inner area (inside the obsidian frame). */
  col: number;
  row: number;
  width: number;
  height: number;
  label: string;
}

/** A parallax layer. scroll 1 moves with the player; below 1 is farther away, above 1 nearer. */
export interface LayerDef {
  id: 'clouds' | 'hills' | 'trees' | 'main' | 'front';
  scroll: number;
  /** Darkens or hazes the layer's tiles (CSS color with alpha). */
  shade?: string;
  /** Tile rows using the legend; '.' is empty. */
  tiles: string[];
}

export interface WorldDef {
  tileSize: number;
  floorRow: number;
  spawnCol: number;
  legend: Record<string, LegendEntry>;
  layers: LayerDef[];
  props: PortalDef[];
}

export const WORLD = data as WorldDef;

export function layer(world: WorldDef, id: LayerDef['id']): LayerDef {
  const found = world.layers.find((l) => l.id === id);
  if (!found) throw new Error(`world.json: no "${id}" layer`);
  return found;
}

/** Size of the main layer: the ground the player walks on. */
export const worldSize = (world: WorldDef) => {
  const tiles = layer(world, 'main').tiles;
  return { width: tiles[0].length * world.tileSize, height: tiles.length * world.tileSize };
};
