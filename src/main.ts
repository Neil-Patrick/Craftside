import './styles/tokens.css';
import './styles/base.css';
import './styles/panel.css';
import './styles/select.css';
import './styles/hud.css';
import './styles/island.css';

import { emit, on } from './bridge';
import { INTERACTABLES, type InteractableId } from './content/interactables';
import type { CharacterDef } from './data/characters';
import { virtualInput } from './input-state';
import { isMuted, setMuted } from './sound-setting';
import { mountTouchControls } from './ui/controls';
import { must } from './ui/dom';
import type { IslandView } from './world3d/start';
import { mountCharacterSelect } from './ui/select';

const status = must('#game-status');
const hud = must('#hud');
const hudTitle = must('#hud-title');
const announcer = must('#announcer');
const prompt = must<HTMLButtonElement>('#interact-prompt');
const promptKeys = must('.prompt-keys', prompt);
const promptTouch = must('.prompt-touch', prompt);
const portalButton = must<HTMLButtonElement>('#enter-portal');
const portalScreen = must('#portal-screen');
const portalTitle = must('#portal-title');
const islandView = must('#island-view');
const islandStatus = must('#island-status');
const soundToggle = must<HTMLButtonElement>('#sound-toggle');

// Sound on/off (remembered on this device; the game listens to the setting).
const showSound = () => soundToggle.setAttribute('aria-pressed', String(!isMuted()));
showSound();
soundToggle.addEventListener('click', () => {
  setMuted(!isMuted());
  showSound();
});

// Ways to use the portal: E and clicking it (handled by the game), the prompt, and the HUD button.
const use = (id: InteractableId) => emit('interact', { id });
portalButton.addEventListener('click', () => use('portal'));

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

// Behind the portal: the 3D island (three.js, loaded only now; the Phaser game sleeps meanwhile).
let island: IslandView | null = null;
let chosen: CharacterDef | null = null; // walks around the island
let visit = 0; // a return before loading finished must not leave a late island behind

async function openIsland(): Promise<void> {
  const thisVisit = ++visit;
  islandStatus.textContent = 'Opening the portal…';
  try {
    if (!chosen) throw new Error('No character chosen');
    const { openIsland } = await import('./world3d/start');
    const view = await openIsland(islandView, {
      characterModel: chosen.model,
      input: virtualInput,
      onProgress: (share) => {
        if (thisVisit === visit) islandStatus.textContent = `Opening the portal… ${Math.round(share * 100)}%`;
      },
    });
    if (thisVisit !== visit) return view.dispose();
    island = view;
    islandStatus.textContent = '';
  } catch (err) {
    if (thisVisit === visit) islandStatus.textContent = 'The enchanting world could not be loaded. Go back through the portal and try again.';
    console.error(err);
  }
}

on('portal:enter', () => {
  hud.hidden = true;
  prompt.hidden = true;
  promptFor = null;
  announcer.textContent = '';
  virtualInput.reset();
  portalScreen.hidden = false;
  portalTitle.focus();
  void openIsland();
});

function returnThroughPortal(): void {
  if (portalScreen.hidden) return;
  visit++;
  island?.dispose();
  island = null;
  virtualInput.reset();
  islandStatus.textContent = '';
  portalScreen.hidden = true;
  hud.hidden = false;
  hudTitle.focus();
  emit('portal:return');
}
must('#portal-back').addEventListener('click', returnThroughPortal);

// Keys behind the portal: Esc goes back; W/A/S/D or arrows walk (held); Q/R turn the camera, +/- zoom.
type Held = 'forward' | 'back' | 'left' | 'right';
const WALK: Record<string, Held> = {
  w: 'forward', arrowup: 'forward', s: 'back', arrowdown: 'back',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
};
const CAMERA: Record<string, () => void> = {
  q: () => island?.turn(-1),
  r: () => island?.turn(1),
  '+': () => island?.zoom(1),
  '=': () => island?.zoom(1),
  '-': () => island?.zoom(-1),
};
portalScreen.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    returnThroughPortal();
    return;
  }
  if (!island || e.altKey || e.ctrlKey || e.metaKey) return;
  const key = e.key.toLowerCase();
  const walk = WALK[key];
  if (walk) virtualInput[walk] = true;
  else if (CAMERA[key]) CAMERA[key]();
  else return;
  e.preventDefault();
});
portalScreen.addEventListener('keyup', (e) => {
  const walk = WALK[e.key.toLowerCase()];
  if (walk) virtualInput[walk] = false;
});

async function enterWorld(character: CharacterDef): Promise<void> {
  chosen = character;
  status.textContent = 'Loading the world…';
  try {
    // Phaser is loaded only once a character is chosen, so the select screen stays light.
    const { startGame } = await import('./game/start');
    startGame(must('#game'), character, () => {
      status.textContent = '';
      hud.hidden = false;
      hudTitle.focus();
    });
  } catch (err) {
    status.textContent = 'The world could not be loaded. Reload the page to try again.';
    console.error(err);
  }
}

mountTouchControls(hud);
mountTouchControls(portalScreen);
mountCharacterSelect(must('#select-screen'), (character) => void enterWorld(character));
