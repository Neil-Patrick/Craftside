import './styles/tokens.css';
import './styles/base.css';
import './styles/panel.css';
import './styles/select.css';
import './styles/hud.css';
import './styles/guide.css';

import { emit, on } from './bridge';
import { ENCHANTING_GUIDE } from './content/enchanting';
import { isMuted, setMuted } from './sound-setting';
import type { CharacterDef } from './data/characters';
import { mountTouchControls } from './ui/controls';
import { must } from './ui/dom';
import { renderGuide } from './ui/guide';
import { createPanel } from './ui/panel';
import { mountCharacterSelect } from './ui/select';

const status = must('#game-status');
const hud = must('#hud');
const hudTitle = must('#hud-title');
const announcer = must('#announcer');
const guideButton = must<HTMLButtonElement>('#open-guide');
const prompt = must<HTMLButtonElement>('#table-prompt');
const soundToggle = must<HTMLButtonElement>('#sound-toggle');

// Sound on/off (remembered on this device; the game listens to the setting).
const showSound = () => soundToggle.setAttribute('aria-pressed', String(!isMuted()));
showSound();
soundToggle.addEventListener('click', () => {
  setMuted(!isMuted());
  showSound();
});

// Guide panel: content from data, open/close driven by the game.
renderGuide(must('#guide-body'), ENCHANTING_GUIDE);
const guide = createPanel(must('#guide-panel'), {
  initialFocus: must('#guide-title'),
  fallbackFocus: hudTitle,
  onOpenChange: (open) => {
    guideButton.setAttribute('aria-expanded', String(open));
    if (!open) emit('panel:closed');
  },
});
on('panel:open', () => guide.open());
on('panel:request-close', () => guide.close());

// Ways to use the table: E (handled by the game), the prompt, and the HUD button.
const interact = () => (guide.isOpen ? guide.close() : emit('table:interact'));
guideButton.addEventListener('click', interact);
prompt.addEventListener('click', interact);

on('table:prompt', ({ visible, x, y }) => {
  prompt.hidden = !visible;
  if (visible) prompt.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
});
on('table:near', ({ near }) => {
  announcer.textContent = near
    ? 'Enchanting table nearby. Press E, or use the Enchanting guide button.'
    : '';
});

async function enterRoom(character: CharacterDef): Promise<void> {
  status.textContent = 'Loading the room…';
  try {
    // Phaser is loaded only once a character is chosen, so the select screen stays light.
    const { startGame } = await import('./game/start');
    startGame(must('#game'), character, () => {
      status.textContent = '';
      hud.hidden = false;
      hudTitle.focus();
    });
  } catch (err) {
    status.textContent = 'The room could not be loaded. Reload the page to try again.';
    console.error(err);
  }
}

mountTouchControls(hud);
mountCharacterSelect(must('#select-screen'), (character) => void enterRoom(character));
