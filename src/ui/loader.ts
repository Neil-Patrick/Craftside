// The loading screen (index.html #loader, styles in loader.css): shown on every page load, painted before any
// script. It leaves once at least MIN_MS have passed since the navigation started AND the world is ready, or
// at MAX_MS at the latest; a key press, click or tap skips the wait. Under ?e2e the minimum is 0 (tests do
// not wait); ?e2e&loader keeps it, so the loader itself can be tested. The bar shows the world's real
// loading progress (bridge 'load:progress') and fills to 100% when the world is ready, before the loader leaves.
import { on } from '../bridge';
import { cssDuration, must } from './dom';

const MIN_MS = 2000;
const MAX_MS = 8000;
const BAR_HOLD_MS = 150; // the full bar stays visible this long before the loader leaves

export function mountLoader(ready: Promise<unknown>, focusAfter: HTMLElement): void {
  const loader = must('#loader');
  const params = new URLSearchParams(location.search);
  const minimum = params.has('e2e') && !params.has('loader') ? 0 : MIN_MS;
  const bar = must('.loader-bar', loader);
  let leaving = false;
  let progress = 0;

  function show(value: number): void {
    progress = Math.max(progress, Math.min(1, value));
    bar.style.setProperty('--progress', String(progress));
    bar.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
  }
  const stopProgress = on('load:progress', (e) => show(e.progress));

  function leave(): void {
    if (leaving) return;
    leaving = true;
    stopProgress();
    show(1);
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
  }

  const elapsed = () => performance.now();
  const settled = ready.then(
    () => undefined,
    () => undefined, // a failed world still shows the title screen and its error
  );
  const wait = Math.max(0, minimum - elapsed());
  // The bar fills to the end first and rests a moment there (no wait under reduced motion: its fill is instant).
  const filled = settled.then(() => {
    show(1);
    return new Promise((resolve) => window.setTimeout(resolve, cssDuration('--duration-loader-bar') + (cssDuration('--duration-loader-bar') ? BAR_HOLD_MS : 0)));
  });
  void Promise.all([filled, new Promise((resolve) => window.setTimeout(resolve, wait))]).then(leave);
  const cap = window.setTimeout(leave, Math.max(0, MAX_MS - elapsed()));

  document.addEventListener('keydown', leave);
  loader.addEventListener('pointerdown', leave);
}
