// Playable characters. Art lives in public/assets/characters/: craftside-*.png are the sprite sheets
// (drawn from the skin-*.png source skins); builder-*.png are the older generated ones (scripts/make-characters.mjs).

/** Sprite sheet layout shared by all characters: one row of 16x32 frames. */
export const SPRITE = {
  frameWidth: 16,
  frameHeight: 32,
  frameCount: 6,
  idleFrames: [0, 1],
  walkFrames: [2, 3, 4, 5],
} as const;

export interface CharacterDef {
  id: string;
  /** Visible name on the select screen */
  label: string;
  /** Short visual description, read by screen readers with the option */
  description: string;
  /** 2D sprite sheet, path relative to the site base */
  sheet: string;
  /** 3D model for the island behind the portal (glTF binary with "Idle" and "Walk"), relative to the site base */
  model: string;
}

export const CHARACTERS: readonly CharacterDef[] = [
  {
    id: 'builder-m',
    label: 'Male builder',
    description: 'Short brown hair, navy and cream varsity jacket, blue jeans.',
    sheet: 'assets/characters/craftside-m.png',
    model: 'models/character-m.glb',
  },
  {
    id: 'builder-f',
    label: 'Female builder',
    description: 'Long blonde hair, pink top, light blue denim shorts.',
    sheet: 'assets/characters/craftside-f.png',
    model: 'models/character-f.glb',
  },
];
