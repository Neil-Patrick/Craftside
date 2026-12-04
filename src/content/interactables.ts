// What the HTML overlay says about each thing the player can use in the room.
// The prompt's visible text is also its accessible name, so they always match.

export interface InteractableText {
  /** Prompt text for keyboard and mouse users. */
  keys: string;
  /** Prompt text on touch screens. */
  touch: string;
  /** Announced to screen readers when the player comes near. */
  nearby: string;
}

export const INTERACTABLES = {
  table: {
    keys: 'Press E to use',
    touch: 'Tap to use',
    nearby: 'Enchanting table nearby. Press E, or use the Enchanting guide button.',
  },
  door: {
    keys: 'Press E to leave',
    touch: 'Tap to leave',
    nearby: 'Door nearby. Press E to leave, or use the Leave room button.',
  },
} as const satisfies Record<string, InteractableText>;

export type InteractableId = keyof typeof INTERACTABLES;
