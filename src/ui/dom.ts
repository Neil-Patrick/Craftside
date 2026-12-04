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
