// Typed access to room.json. Edit the JSON to change the room; this file only describes its shape.
import data from './room.json';

export type LegendEntry = string | { texture: string; backdrop: string };

export interface PropDef {
  id: string;
  type: 'enchanting_table' | 'brewing_stand' | 'anvil';
  col: number;
  label: string;
  interactive?: boolean;
}

export interface RoomDef {
  tileSize: number;
  floorRow: number;
  spawnCol: number;
  wallShade: string;
  legend: Record<string, LegendEntry>;
  props: PropDef[];
  tiles: string[];
}

export const ROOM = data as RoomDef;

export const roomSize = (room: RoomDef) => ({
  width: room.tiles[0].length * room.tileSize,
  height: room.tiles.length * room.tileSize,
});
