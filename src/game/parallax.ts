import type Phaser from 'phaser';
import type { ParallaxLayer } from '../data/world';

type Placeable = Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.ScrollFactor;

interface Entry {
  obj: Placeable;
  baseX: number;
  layer: ParallaxLayer;
}

/**
 * Layered parallax: far layers move slower than the player, near layers faster. Every layer is
 * shifted so all of them line up when the camera is at the anchor scroll, so the world looks as
 * designed there. Flat (all factors 1) under reduced motion.
 */
export class Parallax {
  private readonly entries: Entry[] = [];
  private anchorScrollX = 0;
  private flat = false;

  /** Puts an object on a layer; its current x is its position when the layers line up. */
  add<T extends Placeable>(obj: T, layer: ParallaxLayer): T {
    const entry = { obj, baseX: obj.x, layer };
    this.entries.push(entry);
    this.place(entry);
    return obj;
  }

  /** Moves an object's lined-up position (e.g. a repeating background that grows with the view). */
  setBaseX(obj: Placeable, baseX: number): void {
    const entry = this.entries.find((e) => e.obj === obj);
    if (!entry) return;
    entry.baseX = baseX;
    this.place(entry);
  }

  update(anchorScrollX: number, flat: boolean): void {
    this.anchorScrollX = anchorScrollX;
    this.flat = flat;
    for (const entry of this.entries) this.place(entry);
  }

  private factor(layer: ParallaxLayer): number {
    return this.flat ? 1 : layer.scroll;
  }

  private offset(layer: ParallaxLayer): number {
    // On screen: x - scrollX * f. Equal to the main layer at the anchor when x = base + (f - 1) * anchor.
    return Math.round((this.factor(layer) - 1) * this.anchorScrollX);
  }

  private place({ obj, baseX, layer }: Entry): void {
    obj.setScrollFactor(this.factor(layer), 1);
    obj.x = baseX + this.offset(layer);
  }

  debugState() {
    return this.entries.map(({ layer: l }) => ({ id: l.id, scroll: this.factor(l), offset: this.offset(l) }));
  }
}
