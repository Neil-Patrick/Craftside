import { virtualInput } from '../input-state';

const NUDGE_MS = 250;
const MOVES = ['left', 'right', 'forward', 'back', 'jump'] as const;

/**
 * On-screen movement buttons ([data-move] = left, right, forward, back or jump; shown on touch screens by CSS).
 * Press and hold to walk (or keep hopping). A click without a pointer (keyboard or screen reader
 * activation) walks a short step (or jumps once) instead.
 */
export function mountTouchControls(root: HTMLElement): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-move]')) {
    const dir = MOVES.find((m) => m === button.dataset.move);
    if (!dir) continue;
    const set = (on: boolean) => {
      virtualInput[dir] = on;
      button.classList.toggle('is-pressed', on);
    };

    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        button.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointers (e.g. tests) cannot be captured; holding still works.
      }
      set(true);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(type, () => set(false));
    }
    button.addEventListener('click', (e) => {
      if (e.detail !== 0) return; // real pointer clicks are handled above
      set(true);
      window.setTimeout(() => set(false), NUDGE_MS);
    });
    button.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Sprint toggles ([data-sprint]): a click switches sprinting on or off.
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-sprint]')) {
    button.addEventListener('click', () => {
      virtualInput.sprint = !virtualInput.sprint;
      syncSprintButtons();
    });
  }
}

/** Makes every [data-sprint] button show the current sprint state (call after virtualInput.reset()). */
export function syncSprintButtons(): void {
  for (const button of document.querySelectorAll<HTMLElement>('[data-sprint]')) {
    button.setAttribute('aria-pressed', String(virtualInput.sprint));
    button.classList.toggle('is-pressed', virtualInput.sprint);
  }
}

// Never keep walking after the page loses focus mid-press.
const releaseAll = () => {
  virtualInput.reset();
  syncSprintButtons();
};
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', releaseAll);
