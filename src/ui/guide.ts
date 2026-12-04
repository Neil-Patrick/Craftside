import type { GuideContent } from '../content/guide';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Renders guide content as semantic HTML (text only, no HTML injection). */
export function renderGuide(container: HTMLElement, content: GuideContent): void {
  const parts: HTMLElement[] = [el('p', 'guide-intro', content.intro)];
  if (content.status) parts.push(el('p', 'guide-status', content.status));

  for (const s of content.sections) {
    const section = el('section', 'guide-section');
    const headingId = `guide-${s.id}`;
    section.setAttribute('aria-labelledby', headingId);
    const h = el('h3', 'guide-heading', s.heading);
    h.id = headingId;
    section.append(h);
    for (const p of s.paragraphs ?? []) section.append(el('p', undefined, p));
    if (s.list?.length) {
      const ul = el('ul', 'guide-list');
      for (const item of s.list) ul.append(el('li', undefined, item));
      section.append(ul);
    }
    if (s.placeholder) {
      const note = el('p', 'guide-placeholder');
      note.append(el('strong', undefined, 'Placeholder. '), s.placeholder);
      section.append(note);
    }
    parts.push(section);
  }
  container.replaceChildren(...parts);
}
