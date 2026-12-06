// The shared panels (How to Play, Settings, About): opened by any [data-panel] button on the title screen,
// in the 2D world or on the island; one at a time. Focus moves to the panel's heading and back to the
// button that opened it; Esc (main.ts), the close button or a click outside closes it.
import { onReducedMotionChange, prefersReducedMotion, systemReducesMotion } from '../motion';
import { getSetting, onSettingChange, setSetting } from '../settings';
import { must } from './dom';

export interface Panels {
  /** Opens the panel with this id (closing any other); `by` gets focus back on close. */
  open(id: string, by?: HTMLElement): void;
  /** Closes the open panel (returns false when none was open). */
  close(returnFocus?: boolean): boolean;
  readonly openId: string | null;
  /** While true, [data-panel] buttons do nothing (the island's intro is showing the guide). */
  locked: boolean;
}

export function mountPanels(root: HTMLElement): Panels {
  let open: HTMLElement | null = null;
  let opener: HTMLElement | null = null;
  const setExpanded = (id: string, value: boolean) => {
    for (const b of root.querySelectorAll(`[data-panel="${id}"]`)) b.setAttribute('aria-expanded', String(value));
  };

  const panels: Panels = {
    locked: false,
    get openId() {
      return open?.id ?? null;
    },
    open(id, by) {
      if (open) panels.close(false);
      const panel = must(`#${id}`, root);
      open = panel;
      opener = by ?? null;
      panel.hidden = false;
      setExpanded(id, true);
      must('.panel-title', panel).focus({ preventScroll: true });
    },
    close(returnFocus = true) {
      if (!open) return false;
      const panel = open;
      const back = opener;
      open = null;
      opener = null;
      const hadFocus = panel.contains(document.activeElement);
      panel.hidden = true;
      setExpanded(panel.id, false);
      // Back to the button that opened it, if it is still on screen.
      if ((returnFocus || hadFocus) && back?.checkVisibility()) back.focus({ preventScroll: true });
      return true;
    },
  };

  root.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target : null;
    const button = target?.closest<HTMLElement>('[data-panel]');
    if (button) {
      if (panels.locked) return;
      const id = button.dataset.panel!;
      if (open?.id === id) panels.close();
      else panels.open(id, button);
    } else if (target?.closest('[data-close]')) {
      panels.close();
    }
  });
  // A click or tap anywhere else closes the open panel (without taking focus away from where it went).
  root.ownerDocument.addEventListener('pointerdown', (e) => {
    if (!open || !(e.target instanceof Element)) return;
    if (open.contains(e.target) || e.target.closest('[data-panel]')) return;
    panels.close(false);
  });

  mountSettings(must('#settings', root));
  return panels;
}

/** The settings panel's controls, kept in step with the settings (also when changed elsewhere). */
function mountSettings(panel: HTMLElement): void {
  const sound = must<HTMLInputElement>('#setting-sound', panel);
  const volume = must<HTMLInputElement>('#setting-volume', panel);
  const volumeValue = must<HTMLOutputElement>('#setting-volume-value', panel);
  const motion = must<HTMLInputElement>('#setting-motion', panel);
  const motionNote = must('#setting-motion-note', panel);
  const shadows = must<HTMLInputElement>('#setting-shadows', panel);

  const show = () => {
    sound.checked = !getSetting('muted');
    const percent = Math.round(getSetting('volume') * 100);
    volume.value = String(percent);
    volume.style.setProperty('--fill', `${percent}%`);
    volumeValue.textContent = `${percent}%`;
    // The system's reduced-motion choice cannot be turned off here: shown on and locked.
    const system = systemReducesMotion();
    motion.checked = prefersReducedMotion();
    motion.disabled = system;
    motionNote.hidden = !system;
    shadows.checked = getSetting('shadows');
  };
  show();
  sound.addEventListener('change', () => setSetting('muted', !sound.checked));
  volume.addEventListener('input', () => setSetting('volume', Number(volume.value) / 100));
  motion.addEventListener('change', () => setSetting('reduceMotion', motion.checked));
  shadows.addEventListener('change', () => setSetting('shadows', shadows.checked));
  for (const key of ['muted', 'volume', 'shadows'] as const) onSettingChange(key, show);
  onReducedMotionChange(show);
}
