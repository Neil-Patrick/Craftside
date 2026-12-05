import type Phaser from 'phaser';
import { emit } from '../bridge';
import type { InteractableId } from '../content/interactables';

const NEAR_DISTANCE = 24; // px from the center: "Press E" range

/**
 * Proximity for one usable thing in the world: tells the UI when the player is near and where to
 * draw the "Press E" prompt. Used by the portal; future stations share it.
 */
export class Proximity {
  private near = false;
  private lastPrompt = '';

  /**
   * @param armed false: only becomes usable after the player has stepped out of range once
   * (after coming back through the portal, "Press E to enter" should not greet the player).
   */
  constructor(
    private readonly scene: Phaser.Scene,
    readonly id: InteractableId,
    readonly centerX: number,
    private armed = true,
  ) {}

  get isNear(): boolean {
    return this.near;
  }

  distance(playerX: number): number {
    return Math.abs(playerX - this.centerX);
  }

  /** Not usable until the player has stepped out of range (they are standing in it). */
  disarm(): void {
    this.armed = false;
    if (this.near) {
      this.near = false;
      emit('interactable:near', { id: this.id, near: false });
    }
  }

  /** Returns true when the player came near or left. */
  update(playerX: number): boolean {
    const inRange = this.distance(playerX) <= NEAR_DISTANCE;
    if (!this.armed && !inRange) this.armed = true;
    const near = this.armed && inRange;
    if (near === this.near) return false;
    this.near = near;
    emit('interactable:near', { id: this.id, near });
    return true;
  }

  /** Shows the HTML prompt above worldY (or hides it), in CSS px. Sends only changes. */
  prompt(visible: boolean, worldY: number): void {
    const cam = this.scene.cameras.main;
    const zoom = this.scene.scale.zoom;
    const x = Math.round((this.centerX - cam.worldView.x) * zoom);
    const y = Math.round((worldY - cam.worldView.y) * zoom);
    const key = visible ? `${x},${y}` : 'hidden';
    if (key === this.lastPrompt) return;
    this.lastPrompt = key;
    emit('prompt', { id: this.id, visible, x, y });
  }
}
