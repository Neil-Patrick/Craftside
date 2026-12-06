// What the HTML overlay says about each thing the player can use in the world.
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
  portal: {
    keys: 'Press E to Enter',
    touch: 'Tap to Enter',
    nearby: 'Nether portal nearby. Press E to enter, or use the Lapis and Lore sign above it.',
  },
  brewing: {
    keys: 'Brewing Guide: Coming Soon',
    touch: 'Brewing Guide: Coming Soon',
    nearby: 'Brewing Guide portal nearby. It is coming soon and does not open yet.',
  },
} as const satisfies Record<string, InteractableText>;

export type InteractableId = keyof typeof INTERACTABLES;
