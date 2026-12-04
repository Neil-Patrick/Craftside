import './styles/tokens.css';
import './styles/base.css';
import './styles/panel.css';
import './styles/select.css';
import './styles/hud.css';

import type { CharacterDef } from './data/characters';
import { mountTouchControls } from './ui/controls';
import { must } from './ui/dom';
import { mountCharacterSelect } from './ui/select';

const status = must('#game-status');
const hud = must('#hud');

async function enterRoom(character: CharacterDef): Promise<void> {
  status.textContent = 'Loading the room…';
  try {
    // Phaser is loaded only once a character is chosen, so the select screen stays light.
    const { startGame } = await import('./game/start');
    startGame(must('#game'), character, () => {
      status.textContent = '';
      hud.hidden = false;
      must('#hud-title').focus();
    });
  } catch (err) {
    status.textContent = 'The room could not be loaded. Reload the page to try again.';
    console.error(err);
  }
}

mountTouchControls(hud);
mountCharacterSelect(must('#select-screen'), (character) => void enterRoom(character));
