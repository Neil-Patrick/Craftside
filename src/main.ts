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
import './motion'; // marks <html data-motion> for the CSS before anything is shown
import { ISLAND_DESCRIPTION } from './content/island';
import type { DayPhase } from './data/island';
import { getSetting, onSettingChange, setSetting } from './settings';
import { mountTouchControls } from './ui/controls';
import { mountIslandHud } from './ui/island-hud';
import { cssDuration, must } from './ui/dom';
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
const islandTime = must<HTMLTimeElement>('#island-time');
const islandHud = mountIslandHud(portalScreen);
const soundToggle = must<HTMLButtonElement>('#sound-toggle');

// Sound on/off in the 2D HUD (the island has it in its settings panel); remembered on this device, and the
// 2D game and the island listen to the setting.
const showSound = () => soundToggle.setAttribute('aria-pressed', String(!getSetting('muted')));
showSound();
onSettingChange('muted', showSound);
soundToggle.addEventListener('click', () => setSetting('muted', !getSetting('muted')));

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

/** The island's clock and its view's description (which changes with the time of day). */
async function showIslandTime({ minutes, phase }: { minutes: number; phase: DayPhase }): Promise<void> {
  const { formatIslandTime } = await import('./world3d/time-of-day');
  const time = formatIslandTime(minutes);
  islandTime.dateTime = time.datetime;
  islandTime.textContent = time.text;
  islandView.setAttribute('aria-label', ISLAND_DESCRIPTION[phase]);
}

async function openIsland(): Promise<void> {
  const thisVisit = ++visit;
  islandStatus.textContent = 'Opening the portal…';
  try {
    if (!chosen) throw new Error('No character chosen');
    const { openIsland } = await import('./world3d/start');
    const view = await openIsland(islandView, {
      characterModel: chosen.model,
      input: virtualInput,
      onPortal: travelBack,
      onTime: showIslandTime,
      onProgress: (share) => {
        if (thisVisit === visit) islandStatus.textContent = `Opening the portal… ${Math.round(share * 100)}%`;
      },
    });
    if (thisVisit !== visit) return view.dispose();
    island = view;
    islandStatus.textContent = '';
    islandHud.ready();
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
  islandHud.begin();
  portalTitle.focus();
  void openIsland();
});

function returnThroughPortal(): void {
  portalScreen.classList.remove('is-traveling');
  if (portalScreen.hidden) return;
  visit++;
  island?.dispose();
  island = null;
  virtualInput.reset();
  islandStatus.textContent = '';
  islandTime.textContent = '';
  islandHud.reset();
  portalScreen.hidden = true;
  hud.hidden = false;
  hudTitle.focus();
  emit('portal:return');
}
must('#portal-back').addEventListener('click', returnThroughPortal);

/** Walked into the island's portal: fade to portal purple (none under reduced motion), then back to the 2D world. */
function travelBack(): void {
  if (portalScreen.hidden || portalScreen.classList.contains('is-traveling')) return;
  virtualInput.reset();
  portalScreen.classList.add('is-traveling');
  window.setTimeout(returnThroughPortal, cssDuration('--duration-travel'));
}

// Keys behind the portal, listened to on the whole document so they keep working wherever focus is (and a
// key released after a click on the 3D view is never missed): Esc goes back; W/A/S/D or arrows walk (held);
// Space jumps (held: keeps hopping); +/- zoom. Turning the camera is by dragging.
type Held = 'forward' | 'back' | 'left' | 'right' | 'jump';
const HELD: Record<string, Held> = {
  w: 'forward', arrowup: 'forward', s: 'back', arrowdown: 'back',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
  ' ': 'jump',
};
const ZOOM: Record<string, number> = { '+': 1, '=': 1, '-': -1 };
/** Space on a focused button presses that button, as everywhere else. */
const isControl = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest('button, a, input, select, textarea');
/** Form fields (the settings panel) keep their own keys: arrows move a slider, not the character. */
const isField = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest('input, select, textarea');

document.addEventListener('keydown', (e) => {
  if (portalScreen.hidden) return;
  if (e.key === 'Escape') {
    // Esc closes an open panel first, then goes back.
    if (!islandHud.closePanel()) returnThroughPortal();
    return;
  }
  if (!island || e.altKey || e.ctrlKey || e.metaKey || isField(e.target)) return;
  const key = e.key.toLowerCase();
  const held = HELD[key];
  if (held === 'jump' && isControl(e.target)) return;
  if (held) virtualInput[held] = true;
  else if (ZOOM[key]) island.zoom(ZOOM[key]);
  else return;
  e.preventDefault();
});
document.addEventListener('keyup', (e) => {
  const held = HELD[e.key.toLowerCase()];
  if (held) virtualInput[held] = false;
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
