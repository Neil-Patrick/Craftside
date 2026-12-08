// The welcome screen (index.html #welcome, styles in panels.css): a modal dialog with the required disclaimer,
// shown once on the first visit, when the loading screen has left. Continue or Esc closes it for good (the
// `welcomed` setting) and focus goes back to the title. Under ?e2e it stays away (tests would be blocked)
// unless the URL has &welcome, so it can be tested itself.
import { getSetting, setSetting } from '../settings';
import { must } from './dom';

export function mountWelcome(dialog: HTMLDialogElement, focusAfter: HTMLElement): () => void {
  const params = new URLSearchParams(location.search);
  const skip = params.has('e2e') && !params.has('welcome');
  const continueButton = must<HTMLButtonElement>('.welcome-continue', dialog);

  continueButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    setSetting('welcomed', true);
    focusAfter.focus({ preventScroll: true });
  });

  /** Opens the welcome, unless it was seen already. */
  return function show(): void {
    if (skip || getSetting('welcomed') || dialog.open) return;
    dialog.showModal();
    continueButton.focus();
  };
}
