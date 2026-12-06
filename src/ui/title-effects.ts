// Animated titles (the title screen's logo, the island's title card): the word is split into letters that
// rise in one by one while a glint sweeps across them, with pixel sparkles around (styles: title.css).
import { must } from './dom';

/** Splits `.title-word` inside `title` into letters and scatters `sparkles` into `.title-sparkles`. */
export function splitTitle(title: HTMLElement, sparkles: number): void {
  const word = must('.title-word', title);
  const letters = [...(word.textContent ?? '').trim()];
  // On the title itself: the subtitle and sparkles time themselves after the letters.
  title.style.setProperty('--n', String(letters.length));
  word.replaceChildren(
    ...letters.map((ch, i) => {
      const span = document.createElement('span');
      span.className = ch === ' ' ? 'title-space' : 'title-letter';
      span.textContent = ch === ' ' ? '' : ch;
      span.style.setProperty('--i', String(i));
      return span;
    }),
  );
  const box = must('.title-sparkles', title);
  for (let i = 0; i < sparkles; i++) {
    const s = document.createElement('span');
    s.className = 'title-sparkle';
    // Spread around the middle band, where the word sits; staggered starts.
    s.style.setProperty('--x', `${8 + Math.random() * 84}%`);
    s.style.setProperty('--y', `${30 + Math.random() * 45}%`);
    s.style.setProperty('--d', `${Math.round(300 + Math.random() * 1800)}ms`);
    box.append(s);
  }
}
