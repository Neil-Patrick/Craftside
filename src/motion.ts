import { getSetting, onSettingChange } from './settings';

const query = window.matchMedia('(prefers-reduced-motion: reduce)');

/** True when the system asks for reduced motion (the site setting cannot turn that off). */
export const systemReducesMotion = (): boolean => query.matches;

/** True when motion should be reduced: the system asks for it, or the player chose it in settings. Read it when deciding. */
export const prefersReducedMotion = (): boolean => query.matches || getSetting('reduceMotion');

/** Calls fn whenever the effective reduced-motion choice changes. Returns a function that stops listening. */
export function onReducedMotionChange(fn: (reduced: boolean) => void): () => void {
  const handler = () => fn(prefersReducedMotion());
  query.addEventListener('change', handler);
  const off = onSettingChange('reduceMotion', handler);
  return () => {
    query.removeEventListener('change', handler);
    off();
  };
}

// CSS follows the same choice: data-motion="reduce" on <html> (styles use :root[data-motion='reduce']).
const mark = () => {
  if (prefersReducedMotion()) document.documentElement.dataset.motion = 'reduce';
  else delete document.documentElement.dataset.motion;
};
mark();
onReducedMotionChange(mark);
