import * as THREE from 'three';
import { ISLAND, type DayPhase } from '../data/island';
import { keyframesAt } from '../time';

// The clock itself lives in src/time.ts (shared with the 2D world); these names are kept for the island.
export { clockMinutes as islandMinutes, formatClock as formatIslandTime } from '../time';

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
  const { a, b, t } = keyframesAt(ISLAND.timeOfDay.keys, minutes);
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
