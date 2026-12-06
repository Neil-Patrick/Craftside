// The clock both worlds follow: Philippine time (Asia/Manila), or `?time=HH:MM` in the URL (tests and
// previews). Pure code without three.js or Phaser, so the 2D world and the island can share it.
import { ISLAND, type DayPhase } from './data/island';

export type { DayPhase };

export const DAY_MINUTES = 24 * 60;

/** `?time=HH:MM` in the page URL, as minutes since midnight; null when absent or invalid. */
function overrideMinutes(): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(new URLSearchParams(location.search).get('time') ?? '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: ISLAND.timeOfDay.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Minutes since midnight in the Philippines, or the URL override. */
export function clockMinutes(now = new Date()): number {
  const forced = overrideMinutes();
  if (forced !== null) return forced;
  const parts = clock.formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (get('hour') % 24) * 60 + get('minute');
}

/** Minutes since midnight as a 12-hour time ("6:42 PM") and as HH:MM (for a <time> element's datetime). */
export function formatClock(minutes: number): { text: string; datetime: string } {
  const h = Math.floor(minutes / 60) % 24;
  const m = String(minutes % 60).padStart(2, '0');
  return { text: `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`, datetime: `${String(h).padStart(2, '0')}:${m}` };
}

/**
 * The two keyframes around a moment (keys sorted by `at`, minutes since midnight; the day wraps from the
 * last key to the first) and how far it is from a to b (0..1).
 */
export function keyframesAt<K extends { at: number }>(keys: readonly K[], minutes: number): { a: K; b: K; t: number } {
  const m = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  let i = keys.length - 1;
  while (i > 0 && keys[i].at > m) i--;
  const a = keys[i];
  const b = keys[(i + 1) % keys.length];
  const span = (b.at - a.at + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES;
  return { a, b, t: ((m - a.at + DAY_MINUTES) % DAY_MINUTES) / span };
}

/** Night, dawn, day or dusk: the phase of the island's lighting keyframe at or before this moment. */
export function phaseAt(minutes: number): DayPhase {
  return keyframesAt(ISLAND.timeOfDay.keys, minutes).a.phase;
}
