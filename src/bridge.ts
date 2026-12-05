// The only channel between the Phaser game and the HTML UI. Neither side imports the other.

import type { InteractableId } from './content/interactables';

export interface BridgeEvents {
  /** game → UI: the player came within reach of something usable (the portal), or left it */
  'interactable:near': { id: InteractableId; near: boolean };
  /** game → UI: where to show the "Press E" prompt for an interactable, in CSS px relative to #game */
  prompt: { id: InteractableId; visible: boolean; x: number; y: number };
  /** UI → game: the player asked to use something (prompt, HUD button, clicking it) */
  interact: { id: InteractableId };
  /** game → UI: the portal effect finished; show what is behind the portal */
  'portal:enter': undefined;
  /** UI → game: the player came back through the portal */
  'portal:return': undefined;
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

/** True when keyboard input should go to the page, not the game (typing, or focus inside an overlay). */
export function keysBelongToUi(target: EventTarget | null = document.activeElement): boolean {
  if (!(target instanceof Element)) return false;
  return !!target.closest('input, textarea, select, [contenteditable="true"], [data-owns-keys]');
}
