import type Phaser from 'phaser';
import { asset } from '../ui/dom';

/**
 * Sound effects, copied from the local Minecraft install by `npm run textures` into
 * public/assets/mc/sounds/ (paths under minecraft/sounds/, without .ogg; see scripts/textures.json).
 * Each sound picks one of its variants at random, like the game does.
 */
const SOUNDS = {
  'door-open': { volume: 0.6, variants: ['block/wooden_door/open1', 'block/wooden_door/open2'] },
  'door-close': { volume: 0.6, variants: ['block/wooden_door/close1', 'block/wooden_door/close2', 'block/wooden_door/close3'] },
  step: {
    volume: 0.25,
    variants: ['step/wood1', 'step/wood2', 'step/wood3', 'step/wood4', 'step/wood5', 'step/wood6'],
  },
  enchant: {
    volume: 0.6,
    variants: ['block/enchantment_table/enchant1', 'block/enchantment_table/enchant2', 'block/enchantment_table/enchant3'],
  },
  'book-open': { volume: 0.6, variants: ['item/book/open_flip1', 'item/book/open_flip2', 'item/book/open_flip3'] },
  'book-close': { volume: 0.6, variants: ['item/book/close_put1', 'item/book/close_put2'] },
} as const satisfies Record<string, { volume: number; variants: readonly string[] }>;

export type SoundName = keyof typeof SOUNDS;

const soundKey = (path: string) => `snd:${path}`;
const RECENT = 8; // names kept for automated checks

export class Sounds {
  private readonly missing = new Set<string>();
  private readonly recent: SoundName[] = [];

  constructor(private readonly scene: Phaser.Scene) {}

  /** Queues every variant; files that fail to load are skipped when playing. */
  preload(): void {
    const load = this.scene.load;
    for (const { variants } of Object.values(SOUNDS)) {
      for (const path of variants) load.audio(soundKey(path), asset(`assets/mc/sounds/${path}.ogg`));
    }
    load.on('loaderror', (file: Phaser.Loader.File) => {
      if (file.key.startsWith('snd:')) this.missing.add(file.key);
    });
  }

  /** Call after loading: one warning if sounds are missing (the room works silently without them). */
  reportMissing(): void {
    if (this.missing.size) {
      console.warn(`Craftside: ${this.missing.size} sounds are missing and stay silent. Run "npm run textures" (see README).`);
    }
  }

  play(name: SoundName): void {
    const { volume, variants } = SOUNDS[name];
    const key = soundKey(variants[Math.floor(Math.random() * variants.length)]);
    if (this.missing.has(key) || !this.scene.cache.audio.exists(key)) return;
    this.scene.sound.play(key, { volume });
    if (this.recent.length === RECENT) this.recent.shift();
    this.recent.push(name);
  }

  debugState() {
    return { soundsMissing: this.missing.size, soundsPlayed: [...this.recent] };
  }
}
