import type Phaser from 'phaser';
import { layer as layerDef, type LayerDef, type RoomDef } from '../data/room';

type Placeable = Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.ScrollFactor;

interface Entry {
  obj: Placeable;
  baseX: number;
  layer: LayerDef;
}

/**
 * Layered parallax: far layers move slower than the player, near layers faster. Every layer is
 * shifted so all of them line up when the camera is at the anchor scroll (the enchanting table
 * centered), so the room looks as designed there. Flat (all factors 1) under reduced motion.
 */
export class Parallax {
  private readonly entries: Entry[] = [];
  private anchorScrollX = 0;
  private flat = false;

  constructor(private readonly room: RoomDef) {}

  /** Puts an object on a layer; its current x is its position when the layers line up. */
  add<T extends Placeable>(obj: T, id: LayerDef['id'] = 'main'): T {
    const entry = { obj, baseX: obj.x, layer: layerDef(this.room, id) };
    this.entries.push(entry);
    this.place(entry);
    return obj;
  }

  update(anchorScrollX: number, flat: boolean): void {
    this.anchorScrollX = anchorScrollX;
    this.flat = flat;
    for (const entry of this.entries) this.place(entry);
  }

  private factor(layer: LayerDef): number {
    return this.flat ? 1 : layer.scroll;
  }

  private offset(layer: LayerDef): number {
    // On screen: x - scrollX * f. Equal to the main layer at the anchor when x = base + (f - 1) * anchor.
    return Math.round((this.factor(layer) - 1) * this.anchorScrollX);
  }

  private place({ obj, baseX, layer }: Entry): void {
    obj.setScrollFactor(this.factor(layer), 1);
    obj.x = baseX + this.offset(layer);
  }

  debugState() {
    return this.room.layers.map((l) => ({ id: l.id, scroll: this.factor(l), offset: this.offset(l) }));
  }
}
