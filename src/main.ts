import './styles/tokens.css';
import './styles/base.css';
import './styles/panel.css';
import './styles/select.css';
import './styles/hud.css';
import './styles/guide.css';

import { emit, on } from './bridge';
import { ENCHANTING_GUIDE } from './content/enchanting';
import { INTERACTABLES, type InteractableId } from './content/interactables';
import { isMuted, setMuted } from './sound-setting';
import type { CharacterDef } from './data/characters';
import { virtualInput } from './input-state';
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
const prompt = must<HTMLButtonElement>('#interact-prompt');
const promptKeys = must('.prompt-keys', prompt);
const promptTouch = must('.prompt-touch', prompt);
const leaveButton = must<HTMLButtonElement>('#leave-room');
const selectScreen = must('#select-screen');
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

// Ways to use the table and the door: E (handled by the game), the prompt, and the HUD buttons.
const useTable = () => (guide.isOpen ? guide.close() : emit('interact', { id: 'table' }));
const use = (id: InteractableId) => (id === 'table' ? useTable() : emit('interact', { id }));
guideButton.addEventListener('click', useTable);
leaveButton.addEventListener('click', () => use('door'));

// One prompt, shown for whichever interactable the player is near.
let promptFor: InteractableId | null = null;
prompt.addEventListener('click', () => promptFor && use(promptFor));
on('prompt', ({ id, visible, x, y }) => {
  if (!visible) {
    if (promptFor === id) {
      prompt.hidden = true;
      promptFor = null;
    }
    return;
  }
  if (promptFor !== id) {
    promptFor = id;
    promptKeys.textContent = INTERACTABLES[id].keys;
    promptTouch.textContent = INTERACTABLES[id].touch;
  }
  prompt.hidden = false;
  prompt.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
});
on('interactable:near', ({ id, near }) => {
  if (near) announcer.textContent = INTERACTABLES[id].nearby;
  else if (announcer.textContent === INTERACTABLES[id].nearby) announcer.textContent = '';
});

let stopGame: (() => void) | null = null;

/** Out through the door: back to character select, with the last choice still selected. */
on('room:leave', () => {
  if (guide.isOpen) guide.close();
  hud.hidden = true;
  prompt.hidden = true;
  promptFor = null;
  announcer.textContent = '';
  virtualInput.reset();
  stopGame?.();
  stopGame = null;
  selectScreen.hidden = false;
  must('#select-title').focus();
});

async function enterRoom(character: CharacterDef): Promise<void> {
  status.textContent = 'Loading the room…';
  try {
    // Phaser is loaded only once a character is chosen, so the select screen stays light.
    const { startGame } = await import('./game/start');
    stopGame = startGame(must('#game'), character, () => {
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
