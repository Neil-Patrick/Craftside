// Typed access to room.json. Edit the JSON to change the room; this file only describes its shape.
import data from './room.json';

export type LegendEntry = string | { texture: string; backdrop: string };

export interface PropDef {
  id: string;
  type: 'door' | 'enchanting_table';
  col: number;
  label: string;
  interactive?: boolean;
}

/** A parallax layer. scroll 1 moves with the player; below 1 is farther away, above 1 nearer. */
export interface LayerDef {
  id: 'back' | 'main' | 'front';
  scroll: number;
  /** Room column of the layer's first tile column (default 0). */
  originCol?: number;
  /** Darkens the layer's tiles (CSS color with alpha). */
  shade?: string;
  /** Tile rows using the legend; '.' is empty. A layer without tiles holds only decor. */
  tiles?: string[];
}

export type DecorType =
  | 'end_rod'
  | 'candle'
  | 'purple_candle'
  | 'amethyst_cluster'
  | 'large_amethyst_bud'
  | 'medium_amethyst_bud'
  | 'small_amethyst_bud'
  | 'lantern'
  | 'pillar';

export interface DecorDef {
  type: DecorType;
  /** Center, in tiles. */
  x: number;
  /** Bottom edge, in tiles (a hanging lantern: where its chain starts). */
  y: number;
  layer?: LayerDef['id'];
  /** Lantern only: chain length in px. */
  drop?: number;
}

export interface RoomDef {
  tileSize: number;
  floorRow: number;
  /** Id of the prop the player starts in front of (the door). */
  spawn: string;
  legend: Record<string, LegendEntry>;
  layers: LayerDef[];
  props: PropDef[];
  decor: DecorDef[];
}

export const ROOM = data as RoomDef;

export function layer(room: RoomDef, id: LayerDef['id']): LayerDef {
  const found = room.layers.find((l) => l.id === id);
  if (!found) throw new Error(`room.json: no "${id}" layer`);
  return found;
}

/** The main layer's tiles: the room the player walks in. */
export const mainTiles = (room: RoomDef): string[] => layer(room, 'main').tiles ?? [];

export const roomSize = (room: RoomDef) => {
  const tiles = mainTiles(room);
  return { width: tiles[0].length * room.tileSize, height: tiles.length * room.tileSize };
};
