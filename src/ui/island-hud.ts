// The island's HUD: the intro (black screen with the instructions while loading, which then fly into the
// help button), the title card, and the help and settings panels. The 3D view itself is in src/world3d/.
import { onReducedMotionChange, prefersReducedMotion, systemReducesMotion } from '../motion';
import { getSetting, onSettingChange, setSetting } from '../settings';
import { cssDuration, must } from './dom';

/** The instructions stay at least this long after entering, so there is time to read them. */
const INTRO_MIN_MS = 4000;

const ms = cssDuration;
const SPARKLES = 18;

export interface IslandHud {
  /** The portal was entered: black screen and instructions; loading starts. */
  begin(): void;
  /** The island is ready: the intro leaves (after INTRO_MIN_MS, or sooner on a key or tap). */
  ready(): void;
  /** Closes an open panel (returns false when none was open). */
  closePanel(): boolean;
  /** Back to the 2D world: everything hidden, timers stopped. */
  reset(): void;
  /** Intro still showing (for automated checks). */
  readonly introShowing: boolean;
}

export function mountIslandHud(screen: HTMLElement): IslandHud {
  const intro = must('#island-intro', screen);
  const guide = must('#island-guide', screen);
  const settings = must('#island-settings', screen);
  const title = must('#portal-title', screen);
  const helpButton = must<HTMLButtonElement>('#island-help-button', screen);
  const settingsButton = must<HTMLButtonElement>('#island-settings-button', screen);
  mountSettings(settings);
  mountTitle(title);

  const panels = new Map<HTMLElement, HTMLButtonElement>([
    [guide, helpButton],
    [settings, settingsButton],
  ]);
  let open: HTMLElement | null = null;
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

  function openPanel(panel: HTMLElement): void {
    if (open) closePanel(false);
    open = panel;
    panel.hidden = false;
    panels.get(panel)!.setAttribute('aria-expanded', 'true');
    must('.island-panel-title', panel).focus({ preventScroll: true });
  }

  function closePanel(returnFocus = true): boolean {
    if (!open) return false;
    const panel = open;
    const button = panels.get(panel)!;
    open = null;
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (returnFocus || hadFocus) button.focus({ preventScroll: true });
    return true;
  }

  for (const [panel, button] of panels) {
    button.addEventListener('click', () => {
      if (introUp) return; // the instructions are already on screen
      if (open === panel) closePanel();
      else openPanel(panel);
    });
  }
  // A click or tap anywhere else closes the open panel (without taking focus away from where it went).
  screen.addEventListener('pointerdown', (e) => {
    if (!open || !(e.target instanceof Node)) return;
    if (open.contains(e.target) || panels.get(open)!.contains(e.target)) return;
    closePanel(false);
  });

  /** Title card: fades in, holds, fades out, then is a screen-reader heading again. */
  function showTitle(): void {
    const fade = ms('--duration-title-fade');
    title.classList.add('is-title');
    void title.offsetWidth; // start the fade from transparent
    title.classList.add('is-shown');
    later(() => title.classList.remove('is-shown'), fade + ms('--duration-title-hold'));
    later(() => title.classList.remove('is-title'), fade * 2 + ms('--duration-title-hold'));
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
      guide.hidden = true;
      guide.classList.remove('is-intro', 'is-leaving');
      guide.style.transform = '';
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
    if (!(e.target instanceof Element) || !e.target.closest('.island-actions')) dismissIntro();
  };
  const stopSkip = () => {
    document.removeEventListener('keydown', skipKey);
    screen.removeEventListener('pointerdown', skipTap);
  };

  return {
    begin() {
      this.reset();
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
      screen.addEventListener('pointerdown', skipTap);
      later(dismissIntro, Math.max(0, enteredAt + INTRO_MIN_MS - performance.now()));
    },
    closePanel: () => closePanel(),
    reset() {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      stopSkip();
      closePanel(false);
      introUp = false;
      loaded = false;
      intro.hidden = true;
      intro.classList.remove('is-leaving');
      guide.hidden = true;
      guide.classList.remove('is-intro', 'is-leaving');
      guide.style.transform = '';
      title.classList.remove('is-title', 'is-shown');
      helpButton.classList.remove('is-glowing');
    },
    get introShowing() {
      return introUp;
    },
  };
}

/** Splits the title card's word into letters (for the staggered rise and glint) and scatters the sparkles. */
function mountTitle(title: HTMLElement): void {
  const word = must('.title-word', title);
  const letters = [...(word.textContent ?? '')];
  title.style.setProperty('--n', String(letters.length)); // on the h1: the subtitle and sparkles time themselves after the letters
  word.replaceChildren(
    ...letters.map((ch, i) => {
      const span = document.createElement('span');
      span.className = ch === ' ' ? 'title-space' : 'title-letter';
      span.textContent = ch === ' ' ? '' : ch;
      span.style.setProperty('--i', String(i));
      return span;
    }),
  );
  const sparkles = must('.title-sparkles', title);
  for (let i = 0; i < SPARKLES; i++) {
    const s = document.createElement('span');
    s.className = 'title-sparkle';
    // Spread around the middle band, where the title sits; staggered starts.
    s.style.setProperty('--x', `${10 + Math.random() * 80}%`);
    s.style.setProperty('--y', `${38 + Math.random() * 30}%`);
    s.style.setProperty('--d', `${Math.round(300 + Math.random() * 1800)}ms`);
    sparkles.append(s);
  }
}

/** The settings panel's controls, kept in step with the settings (also when changed elsewhere). */
function mountSettings(panel: HTMLElement): void {
  const sound = must<HTMLInputElement>('#setting-sound', panel);
  const volume = must<HTMLInputElement>('#setting-volume', panel);
  const volumeValue = must<HTMLOutputElement>('#setting-volume-value', panel);
  const motion = must<HTMLInputElement>('#setting-motion', panel);
  const motionNote = must('#setting-motion-note', panel);
  const shadows = must<HTMLInputElement>('#setting-shadows', panel);

  const show = () => {
    sound.checked = !getSetting('muted');
    const percent = Math.round(getSetting('volume') * 100);
    volume.value = String(percent);
    volume.style.setProperty('--fill', `${percent}%`);
    volumeValue.textContent = `${percent}%`;
    // The system's reduced-motion choice cannot be turned off here: shown on and locked.
    const system = systemReducesMotion();
    motion.checked = prefersReducedMotion();
    motion.disabled = system;
    motionNote.hidden = !system;
    shadows.checked = getSetting('shadows');
  };
  show();
  sound.addEventListener('change', () => setSetting('muted', !sound.checked));
  volume.addEventListener('input', () => setSetting('volume', Number(volume.value) / 100));
  motion.addEventListener('change', () => setSetting('reduceMotion', motion.checked));
  shadows.addEventListener('change', () => setSetting('shadows', shadows.checked));
  for (const key of ['muted', 'volume', 'shadows'] as const) onSettingChange(key, show);
  onReducedMotionChange(show);
}
