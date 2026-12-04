// The only channel between the Phaser game and the HTML UI. Neither side imports the other.

import type { InteractableId } from './content/interactables';

export interface BridgeEvents {
  /** game → UI: the player came within reach of something usable (table, door), or left it */
  'interactable:near': { id: InteractableId; near: boolean };
  /** game → UI: where to show the "Press E" prompt for an interactable, in CSS px relative to #game */
  prompt: { id: InteractableId; visible: boolean; x: number; y: number };
  /** UI → game: the player asked to use something (prompt, HUD button) */
  interact: { id: InteractableId };
  /** game → UI: the opening animation finished; show the guide panel */
  'panel:open': undefined;
  /** game → UI: the player walked away; close the guide panel */
  'panel:request-close': undefined;
  /** UI → game: the guide panel closed (any reason) */
  'panel:closed': undefined;
  /** game → UI: the player went out through the door; go back to character select */
  'room:leave': undefined;
}

type Key = keyof BridgeEvents;
const target = new EventTarget();

export function emit<K extends Key>(type: K, ...detail: BridgeEvents[K] extends undefined ? [] : [BridgeEvents[K]]): void {
  target.dispatchEvent(new CustomEvent(type, { detail: detail[0] }));
}

/** Subscribes to an event; returns an unsubscribe function. */
export function on<K extends Key>(type: K, fn: (detail: BridgeEvents[K]) => void): () => void {
  const handler = (e: Event) => fn((e as CustomEvent<BridgeEvents[K]>).detail);
  target.addEventListener(type, handler);
  return () => target.removeEventListener(type, handler);
}

/** True when keyboard input should go to the page, not the game (typing, or focus inside a panel). */
export function keysBelongToUi(target: EventTarget | null = document.activeElement): boolean {
  if (!(target instanceof Element)) return false;
  return !!target.closest('input, textarea, select, [contenteditable="true"], [data-owns-keys]');
}
