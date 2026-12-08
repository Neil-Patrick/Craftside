// The loading screen (index.html #loader, styles in loader.css): shown on every page load, painted before any
// script. It leaves once at least MIN_MS have passed since the navigation started AND the world is ready, or
// at MAX_MS at the latest; a key press, click or tap skips the wait. Under ?e2e the minimum is 0 (tests do
// not wait); ?e2e&loader keeps it, so the loader itself can be tested.
import { cssDuration, must } from './dom';

const MIN_MS = 2000;
const MAX_MS = 8000;

/** `onLeave`: called once the loader starts to leave (the welcome screen opens then). */
export function mountLoader(ready: Promise<unknown>, focusAfter: HTMLElement, onLeave?: () => void): void {
  const loader = must('#loader');
  const params = new URLSearchParams(location.search);
  const minimum = params.has('e2e') && !params.has('loader') ? 0 : MIN_MS;
  let leaving = false;

  function leave(): void {
    if (leaving) return;
    leaving = true;
    document.removeEventListener('keydown', leave);
    window.clearTimeout(cap);
    // The title's letters rise in once the loader is gone (they ran behind it otherwise).
    focusAfter.classList.remove('is-shown');
    void focusAfter.offsetWidth;
    focusAfter.classList.add('is-shown');
    if (must('#ui').dataset.place === 'title') focusAfter.focus({ preventScroll: true });
    loader.classList.add('is-leaving');
    const fade = cssDuration('--duration-loader-fade');
    // transitionend never fires when the fade is 0ms (reduced motion), so a timer ends it.
    window.setTimeout(() => loader.remove(), fade + 50);
    onLeave?.();
  }

  const elapsed = () => performance.now();
  const settled = ready.then(
    () => undefined,
    () => undefined, // a failed world still shows the title screen and its error
  );
  const wait = Math.max(0, minimum - elapsed());
  void Promise.all([settled, new Promise((resolve) => window.setTimeout(resolve, wait))]).then(leave);
  const cap = window.setTimeout(leave, Math.max(0, MAX_MS - elapsed()));

  document.addEventListener('keydown', leave);
  loader.addEventListener('pointerdown', leave);
}
