// Player settings, remembered on this device (localStorage) and shared by the 2D world and the island.
// The settings panel (src/ui/panels.ts) changes them; the game and the island listen.

export interface Settings {
  /** Sound effects off. */
  muted: boolean;
  /** Master volume, 0..1. */
  volume: number;
  /** Less motion on this site, even when the system does not ask for it (see src/motion.ts). */
  reduceMotion: boolean;
  /** Sun and moon shadows on the island. */
  shadows: boolean;
  /** The last character chosen (its id), so the title screen's Lapis and Lore button can go straight there. */
  character: string | null;
  /** The welcome screen with the disclaimer was seen (it shows on the first visit only: src/ui/welcome.ts). */
  welcomed: boolean;
}

type Key = keyof Settings;

const STORAGE: Record<Key, string> = {
  muted: 'craftside:muted',
  volume: 'craftside:volume',
  reduceMotion: 'craftside:reduce-motion',
  shadows: 'craftside:shadows',
  character: 'craftside:character',
  welcomed: 'craftside:welcomed',
};

const defaults = (): Settings => ({
  muted: false,
  volume: 1,
  reduceMotion: false,
  shadows: true,
  character: null,
  welcomed: false,
});

function read<K extends Key>(key: K, fallback: Settings[K]): Settings[K] {
  try {
    const raw = localStorage.getItem(STORAGE[key]);
    if (raw === null) return fallback;
    if (key === 'character') return raw as Settings[K];
    if (typeof fallback === 'boolean') return (raw === 'true') as Settings[K];
    const n = Number(raw);
    return (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback) as Settings[K];
  } catch {
    return fallback; // storage blocked: defaults for this visit
  }
}

const current: Settings = (() => {
  const d = defaults();
  return { muted: read('muted', d.muted), volume: read('volume', d.volume), reduceMotion: read('reduceMotion', d.reduceMotion), shadows: read('shadows', d.shadows), character: read('character', d.character), welcomed: read('welcomed', d.welcomed) };
})();
const listeners: { [K in Key]: ((value: Settings[K]) => void)[] } = { muted: [], volume: [], reduceMotion: [], shadows: [], character: [], welcomed: [] };

export const getSetting = <K extends Key>(key: K): Settings[K] => current[key];

export function setSetting<K extends Key>(key: K, value: Settings[K]): void {
  if (current[key] === value) return;
  current[key] = value;
  try {
    if (value === null) localStorage.removeItem(STORAGE[key]);
    else localStorage.setItem(STORAGE[key], String(value));
  } catch {
    // not remembered, but still applied
  }
  for (const fn of listeners[key]) fn(value);
}

/** Calls fn whenever the setting changes. Returns a function that stops listening. */
export function onSettingChange<K extends Key>(key: K, fn: (value: Settings[K]) => void): () => void {
  const list = listeners[key];
  list.push(fn);
  return () => {
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  };
}

/** Volume to play at: 0 when muted. */
export const effectiveVolume = (): number => (current.muted ? 0 : current.volume);

/** Calls fn when muting or the volume changes (with the volume to play at). */
export function onVolumeChange(fn: (volume: number) => void): () => void {
  const a = onSettingChange('muted', () => fn(effectiveVolume()));
  const b = onSettingChange('volume', () => fn(effectiveVolume()));
  return () => {
    a();
    b();
  };
}
