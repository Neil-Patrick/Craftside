// The only channel between the Phaser game and the HTML UI. Neither side imports the other.

export interface BridgeEvents {
  /** game → UI: the player came within reach of the enchanting table, or left it */
  'table:near': { near: boolean };
  /** game → UI: where to show the "Press E" prompt, in CSS px relative to #game */
  'table:prompt': { visible: boolean; x: number; y: number };
  /** UI → game: the player asked to use the table (prompt, HUD button) */
  'table:interact': undefined;
  /** game → UI: the opening animation finished; show the guide panel */
  'panel:open': undefined;
  /** game → UI: the player walked away; close the guide panel */
  'panel:request-close': undefined;
  /** UI → game: the guide panel closed (any reason) */
  'panel:closed': undefined;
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
