// Sound on/off, chosen with the HUD button and remembered on this device. Read by the game.
const STORAGE_KEY = 'craftside:muted';
const listeners: ((muted: boolean) => void)[] = [];

function load(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false; // storage blocked: sound stays on for this visit
  }
}

let muted = load();

export const isMuted = (): boolean => muted;

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    // not remembered, but still applied
  }
  for (const fn of listeners) fn(value);
}

/** Calls fn whenever sound is turned on or off. Returns a function that stops listening. */
export function onMutedChange(fn: (muted: boolean) => void): () => void {
  listeners.push(fn);
  return () => listeners.splice(listeners.indexOf(fn), 1);
}
