/** querySelector that fails loudly when markup and code drift apart. */
export function must<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
}

/** Resolves a public/ asset path against the site base (works when hosted in a subfolder). */
export function asset(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`;
}

/** Reads a design token (CSS custom property) so the game uses the same values as the CSS. */
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** A CSS duration token in milliseconds ("600ms" or "0.6s"; the production CSS minifier writes ".6s"). */
export function cssDuration(name: string): number {
  const value = cssVar(name);
  const n = parseFloat(value) || 0;
  return value.endsWith('ms') ? n : value.endsWith('s') ? n * 1000 : n;
}
