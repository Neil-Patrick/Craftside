// What the 3D island's view says to screen readers: the scene changes with the time of day.
import type { DayPhase } from '../data/island';

const SCENE =
  'an enchanting table with a floating book, surrounded by bookshelves, cherry trees, candles, amethyst and a Nether portal.';

export const ISLAND_DESCRIPTION: Record<DayPhase, string> = {
  night: `Your character on a floating island at night under the moon: ${SCENE}`,
  dawn: `Your character on a floating island at sunrise: ${SCENE}`,
  day: `Your character on a floating island in daylight: ${SCENE}`,
  dusk: `Your character on a floating island at sunset: ${SCENE}`,
};

/** The island's clock: the phase and where the time is from (the time itself is formatted in code). */
export const ISLAND_CLOCK = {
  phase: { night: 'Night', dawn: 'Dawn', day: 'Day', dusk: 'Dusk' } satisfies Record<DayPhase, string>,
  zone: 'Philippine time',
};
