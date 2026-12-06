// The island's intro (black screen with the instructions while loading, which then fly into the help
// button) and its title card. The panels themselves are shared (src/ui/panels.ts); the 3D view is in src/world3d/.
import { prefersReducedMotion } from '../motion';
import { cssDuration, must } from './dom';
import type { Panels } from './panels';
import { splitTitle } from './title-effects';

/** The instructions stay at least this long after entering, so there is time to read them. */
const INTRO_MIN_MS = 4000;
const SPARKLES = 18;

const ms = cssDuration;

export interface IslandHud {
  /** The portal was entered: black screen and instructions; loading starts. */
  begin(): void;
  /** The island is ready: the intro leaves (after INTRO_MIN_MS, or sooner on a key or tap). */
  ready(): void;
  /** Leaving the island: everything hidden, timers stopped. */
  reset(): void;
  /** Intro still showing (for automated checks). */
  readonly introShowing: boolean;
}

export function mountIslandHud(screen: HTMLElement, panels: Panels, guide: HTMLElement): IslandHud {
  const intro = must('#island-intro', screen);
  const title = must('#portal-title', screen);
  const helpButton = must<HTMLButtonElement>('[data-panel="guide"]', screen);
  splitTitle(title, SPARKLES);

  let introUp = false;
  let loaded = false;
  let enteredAt = 0;
  const timers = new Set<number>();
  const later = (fn: () => void, delay: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, delay);
    timers.add(id);
  };

  /** Title card: fades in, holds, fades out, then is a screen-reader heading again. */
  function showTitle(): void {
    const fade = ms('--duration-title-fade');
    title.classList.add('is-title');
    void title.offsetWidth; // start the fade from transparent
    title.classList.add('is-shown');
    later(() => title.classList.add('is-leaving'), fade + ms('--duration-title-hold'));
    later(() => title.classList.remove('is-title', 'is-shown', 'is-leaving'), fade * 2 + ms('--duration-title-hold'));
  }

  function hideGuide(): void {
    guide.hidden = true;
    guide.classList.remove('is-intro', 'is-leaving');
    guide.style.transform = '';
    panels.locked = false;
  }

  /** The instructions shrink into the help button, the black screen fades, then the title shows. */
  function dismissIntro(): void {
    if (!introUp || !loaded) return;
    introUp = false;
    stopSkip();
    const duration = ms('--duration-intro');
    if (duration > 0) {
      const from = guide.getBoundingClientRect();
      const to = helpButton.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      guide.classList.add('is-leaving');
      guide.style.transform = `translate(${dx}px, ${dy}px) scale(${Math.max(0.05, to.width / from.width)})`;
      intro.classList.add('is-leaving');
    }
    later(() => {
      hideGuide();
      intro.hidden = true;
      intro.classList.remove('is-leaving');
      if (!prefersReducedMotion()) {
        helpButton.classList.add('is-glowing');
        later(() => helpButton.classList.remove('is-glowing'), 1600);
      }
      showTitle();
    }, duration);
  }

  // Once loaded, any key (but Esc, which goes back) or a tap skips the rest of the intro.
  const skipKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') dismissIntro();
  };
  const skipTap = (e: PointerEvent) => {
    if (!(e.target instanceof Element) || !e.target.closest('.icon-bar')) dismissIntro();
  };
  const stopSkip = () => {
    document.removeEventListener('keydown', skipKey);
    document.removeEventListener('pointerdown', skipTap);
  };

  const hud: IslandHud = {
    begin() {
      hud.reset();
      panels.close(false);
      panels.locked = true; // the help button waits until the instructions are in it
      introUp = true;
      loaded = false;
      enteredAt = performance.now();
      intro.hidden = false;
      guide.classList.add('is-intro');
      guide.hidden = false;
    },
    ready() {
      if (!introUp) return;
      loaded = true;
      document.addEventListener('keydown', skipKey);
      document.addEventListener('pointerdown', skipTap);
      later(dismissIntro, Math.max(0, enteredAt + INTRO_MIN_MS - performance.now()));
    },
    reset() {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      stopSkip();
      if (introUp || guide.classList.contains('is-intro')) hideGuide();
      introUp = false;
      loaded = false;
      intro.hidden = true;
      intro.classList.remove('is-leaving');
      title.classList.remove('is-title', 'is-shown', 'is-leaving');
      helpButton.classList.remove('is-glowing');
    },
    get introShowing() {
      return introUp;
    },
  };
  return hud;
}
