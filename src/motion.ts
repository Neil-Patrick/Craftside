const query = window.matchMedia('(prefers-reduced-motion: reduce)');

/** True when the user asked the OS/browser to reduce motion. Read it when deciding, not once at startup. */
export const prefersReducedMotion = (): boolean => query.matches;

/** Calls fn whenever the reduced-motion preference changes. Returns a function that stops listening. */
export function onReducedMotionChange(fn: (reduced: boolean) => void): () => void {
  const handler = () => fn(query.matches);
  query.addEventListener('change', handler);
  return () => query.removeEventListener('change', handler);
}
