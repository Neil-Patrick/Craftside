import * as THREE from 'three';
import { ISLAND, type DayPhase } from '../data/island';

const DAY_MINUTES = 24 * 60;

/** `?time=HH:MM` in the page URL (tests and previews), as minutes since midnight; null when absent or invalid. */
function overrideMinutes(): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(new URLSearchParams(location.search).get('time') ?? '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: ISLAND.timeOfDay.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Minutes since midnight on the island's clock (Philippine time), or the URL override. */
export function islandMinutes(now = new Date()): number {
  const forced = overrideMinutes();
  if (forced !== null) return forced;
  const parts = clock.formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return (get('hour') % 24) * 60 + get('minute');
}

/** Minutes since midnight as a 12-hour time ("6:42 PM") and as HH:MM (for a <time> element's datetime). */
export function formatIslandTime(minutes: number): { text: string; datetime: string } {
  const h = Math.floor(minutes / 60) % 24;
  const m = String(minutes % 60).padStart(2, '0');
  return { text: `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`, datetime: `${String(h).padStart(2, '0')}:${m}` };
}

/** Lighting at one moment, blended between the two keyframes around it. */
export interface Lighting {
  phase: DayPhase;
  sky: THREE.Color;
  light: { color: THREE.Color; intensity: number; direction: THREE.Vector3 };
  ambient: { sky: THREE.Color; ground: THREE.Color; intensity: number };
  bloom: number;
  lamps: number;
}

const lerp = THREE.MathUtils.lerp;
const color = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export function lightingAt(minutes: number): Lighting {
  const keys = ISLAND.timeOfDay.keys;
  const m = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  let i = keys.length - 1;
  while (i > 0 && keys[i].at > m) i--;
  const a = keys[i];
  const b = keys[(i + 1) % keys.length];
  const span = (b.at - a.at + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES;
  const t = ((m - a.at + DAY_MINUTES) % DAY_MINUTES) / span;
  const da = new THREE.Vector3(...a.light.position).normalize();
  const db = new THREE.Vector3(...b.light.position).normalize();
  return {
    phase: a.phase,
    sky: color(a.sky, b.sky, t),
    light: {
      color: color(a.light.color, b.light.color, t),
      intensity: lerp(a.light.intensity, b.light.intensity, t),
      direction: da.lerp(db, t).normalize(),
    },
    ambient: {
      sky: color(a.ambient.sky, b.ambient.sky, t),
      ground: color(a.ambient.ground, b.ambient.ground, t),
      intensity: lerp(a.ambient.intensity, b.ambient.intensity, t),
    },
    bloom: lerp(a.bloom, b.bloom, t),
    lamps: lerp(a.lamps, b.lamps, t),
  };
}
