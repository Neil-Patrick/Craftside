// The only channel between the Phaser game and the HTML UI. Neither side imports the other.

import type { InteractableId } from './content/interactables';

export interface BridgeEvents {
  /** game → UI: the player came within reach of something usable (the portal), or left it */
  'interactable:near': { id: InteractableId; near: boolean };
  /** game → UI: where to show the "Press E" prompt for an interactable, in CSS px relative to #game */
  prompt: { id: InteractableId; visible: boolean; x: number; y: number };
  /**
   * game → UI: where a portal's HTML sign stands ("Lapis and Lore" above its book; "Coming Soon" over the Brewing
   * Guide portal), in CSS px relative to #game;
   * `viewWidth`: the game view's width in CSS px; `zoom`: the world's pixel zoom. Not visible while there is
   * no player (title screen) or the camera is still gliding down; `onScreen`: the portal (its archway) is at least partly inside the view.
   * Sent only when something changed.
   */
  'portal:anchor': { id: InteractableId; visible: boolean; onScreen: boolean; x: number; y: number; viewWidth: number; zoom: number };
  /** game → UI: the player tried to use something that is not open yet (the Brewing Guide portal): its sign shakes */
  'interact:denied': { id: InteractableId };
  /** UI → game: the player asked to use something (prompt, portal sign, clicking it) */
  interact: { id: InteractableId };
  /** game → UI: the portal effect finished; show what is behind the portal */
  'portal:enter': undefined;
  /** game → UI: the portal was used on a device without the 3D island (phones, tablets): open the Enchanting Guide */
  'portal:guide': undefined;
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

/**
 * True when keyboard input should go to the page, not the game (typing, focus inside an overlay, or a modal
 * dialog open: the enchanting guide can open over the 2D world, and focus may rest on its plain text).
 */
export function keysBelongToUi(target: EventTarget | null = document.activeElement): boolean {
  if (document.querySelector('dialog[open]')) return true;
  if (!(target instanceof Element)) return false;
  return !!target.closest('input, textarea, select, [contenteditable="true"], [data-owns-keys]');
}
