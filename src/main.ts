import './styles/tokens.css';
import './styles/base.css';
import './styles/panel.css';
import './styles/select.css';
import './styles/hud.css';
import './styles/island.css';
import './styles/panels.css';
import './styles/title.css';
import './styles/enchanting.css';

import { emit, on } from './bridge';
import { INTERACTABLES, type InteractableId } from './content/interactables';
import { CHARACTERS, type CharacterDef } from './data/characters';
import { virtualInput } from './input-state';
import './motion'; // marks <html data-motion> for the CSS before anything is shown
import { ISLAND_DESCRIPTION } from './content/island';
import type { DayPhase } from './data/island';
import { getSetting, setSetting } from './settings';
import { clockMinutes, formatClock } from './time';
import { mountTouchControls, syncSprintButtons } from './ui/controls';
import { mountEnchanting } from './ui/enchanting';
import { mountIslandHud } from './ui/island-hud';
import { cssDuration, must } from './ui/dom';
import { mountPanels } from './ui/panels';
import { mountUiSounds } from './ui/ui-sound';
import { splitTitle } from './ui/title-effects';
import type { GameHandle } from './game/start';
import type { IslandView } from './world3d/start';
import { mountCharacterSelect } from './ui/select';

/** Where the player is; the overlay (#ui[data-place]) shows the matching panels and guide rows. */
type Place = 'title' | 'select' | 'world' | 'island';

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
const ui = must('#ui');
const titleScreen = must('#title-screen');
const titleLogo = must('#title-logo');
const selectScreen = must('#select-screen');
const selectTitle = must('#select-title');
mountUiSounds(document);
const panels = mountPanels(ui);
const enchanting = mountEnchanting(must<HTMLDialogElement>('#enchanting'), must<HTMLButtonElement>('#enchant-open'));

/** The enchanting table's guide: stops the character (keys and touch buttons do nothing while it is open). */
function openEnchanting(by?: HTMLElement | null): void {
  panels.close(false);
  resetInput();
  enchanting.open(by);
}
const islandHud = mountIslandHud(portalScreen, panels, must('#guide'));
splitTitle(titleLogo, 14);

const place = () => ui.dataset.place as Place;
function setPlace(next: Place): void {
  panels.close(false);
  ui.dataset.place = next;
}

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
function showIslandTime({ minutes, phase }: { minutes: number; phase: DayPhase }): void {
  const time = formatClock(minutes);
  islandTime.dateTime = time.datetime;
  islandTime.textContent = time.text;
  islandView.setAttribute('aria-label', ISLAND_DESCRIPTION[phase]);
}

/** The table on the island's view, for the Enchant button (the island may still be finishing its setup). */
const tableView = { tableOnView: (out: { x: number; y: number }) => island?.tableOnView(out) ?? false };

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
      onTableNear: (near) => enchanting.setNear(near, tableView),
      onTable: () => openEnchanting(),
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

function resetInput(): void {
  virtualInput.reset();
  syncSprintButtons();
}

/** Set when the island was asked for from the title screen (Lapis and Lore): the portal is used for it then. */
let islandRequested = false;

on('portal:enter', () => {
  // Only from the world, or when asked for; anything else is a stray way in: close the portal again.
  if (place() !== 'world' && !islandRequested) {
    emit('portal:return');
    return;
  }
  islandRequested = false;
  hud.hidden = true;
  prompt.hidden = true;
  promptFor = null;
  announcer.textContent = '';
  resetInput();
  setPlace('island');
  portalScreen.hidden = false;
  islandHud.begin();
  portalTitle.focus();
  void openIsland();
});

/** Leaves the island: back into the 2D world (standing in the portal), or on to the title screen. */
function returnThroughPortal(toMenu = false): void {
  portalScreen.classList.remove('is-traveling');
  if (portalScreen.hidden) return;
  visit++;
  enchanting.close();
  enchanting.setNear(false, null);
  island?.dispose();
  island = null;
  resetInput();
  islandStatus.textContent = '';
  islandTime.textContent = '';
  islandHud.reset();
  portalScreen.hidden = true;
  emit('portal:return');
  if (toMenu) {
    goToMenu();
    return;
  }
  setPlace('world');
  hud.hidden = false;
  hudTitle.focus();
}
must('#portal-back').addEventListener('click', () => returnThroughPortal(true));

/** Walked into the island's portal: fade to portal purple (none under reduced motion), then back to the 2D world. */
function travelBack(): void {
  if (portalScreen.hidden || portalScreen.classList.contains('is-traveling')) return;
  resetInput();
  portalScreen.classList.add('is-traveling');
  window.setTimeout(returnThroughPortal, cssDuration('--duration-travel'));
}

// Keys behind the portal, listened to on the whole document so they keep working wherever focus is (and a
// key released after a click on the 3D view is never missed): Esc goes back; W/A/S/D or arrows walk (held);
// Space jumps (held: keeps hopping); +/- zoom; E at the enchanting table opens its guide. Turning the camera is by dragging.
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

// Esc anywhere: closes an open panel first; then, on the island, goes back; on character select, to the title.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (enchanting.close()) return;
  if (panels.close()) return;
  if (place() === 'island') returnThroughPortal();
  else if (place() === 'select') goToMenu();
});

document.addEventListener('keydown', (e) => {
  if (portalScreen.hidden || e.key === 'Escape') return;
  if (!island || enchanting.isOpen || e.altKey || e.ctrlKey || e.metaKey || isField(e.target)) return;
  if (e.key === 'Shift') {
    virtualInput.sprint = true; // a modifier: the browser keeps its own use of it
    syncSprintButtons();
    return;
  }
  const key = e.key.toLowerCase();
  if (key === 'e' && enchanting.near && !e.repeat) {
    e.preventDefault();
    openEnchanting();
    return;
  }
  const held = HELD[key];
  if (held === 'jump' && isControl(e.target)) return;
  if (held) virtualInput[held] = true;
  else if (ZOOM[key]) island.zoom(ZOOM[key]);
  else return;
  e.preventDefault();
});
document.addEventListener('keyup', (e) => {
  if (e.key === 'Shift' && !portalScreen.hidden) {
    virtualInput.sprint = false;
    syncSprintButtons();
    return;
  }
  const held = HELD[e.key.toLowerCase()];
  if (held) virtualInput[held] = false;
});

// The 2D world: Phaser starts behind the title screen (its backdrop, no player) and gets a character later.
let game: Promise<GameHandle> | null = null;
/** What to do once the world has the chosen character: show it, or walk straight into the portal. */
let next: 'world' | 'island' | null = null;

function onWorldReady(): void {
  status.textContent = '';
  const go = next;
  next = null;
  if (go === 'world') {
    setPlace('world');
    hud.hidden = false;
    hudTitle.focus();
  } else if (go === 'island') {
    islandRequested = true;
    use('portal'); // the same way in as the player's: the portal's fade, then the island
  }
}

function loadGame(): Promise<GameHandle> {
  game ??= new Promise<GameHandle>((resolve, reject) => {
    import('./game/start')
      .then(({ startGame }) => {
        let first = true;
        const handle = startGame(must('#game'), () => {
          if (first) {
            first = false;
            resolve(handle);
          } else {
            onWorldReady();
          }
        });
      })
      .catch(reject);
  });
  return game;
}

/** Into the world with this character (remembered for the title screen's Lapis and Lore button). */
async function play(character: CharacterDef, then: 'world' | 'island'): Promise<void> {
  chosen = character;
  setSetting('character', character.id);
  titleScreen.hidden = true;
  selectScreen.hidden = true;
  status.textContent = 'Loading the world…';
  try {
    next = then;
    (await loadGame()).setCharacter(character);
  } catch (err) {
    status.textContent = 'The world could not be loaded. Reload the page to try again.';
    console.error(err);
  }
}

/** Character select; after choosing, into the world or straight to Lapis and Lore. */
let afterSelect: 'world' | 'island' = 'world';
function showSelect(then: 'world' | 'island'): void {
  afterSelect = then;
  const remembered = getSetting('character');
  const input = remembered ? document.getElementById(`char-${remembered}`) : null;
  if (input instanceof HTMLInputElement) input.checked = true;
  titleScreen.hidden = true;
  selectScreen.hidden = false;
  setPlace('select');
  selectTitle.focus();
}

/** The title screen, over the world without a player. */
function goToMenu(): void {
  setPlace('title');
  hud.hidden = true;
  prompt.hidden = true;
  promptFor = null;
  announcer.textContent = '';
  resetInput();
  selectScreen.hidden = true;
  titleScreen.hidden = false;
  next = null;
  islandRequested = false;
  if (chosen) void loadGame().then((g) => g.setCharacter(null));
  titleLogo.focus();
}

must('#title-play').addEventListener('click', () => showSelect('world'));
must('#title-lore').addEventListener('click', () => {
  const remembered = CHARACTERS.find((c) => c.id === getSetting('character'));
  if (remembered) void play(remembered, 'island');
  else showSelect('island');
});
must('#select-back').addEventListener('click', goToMenu);
must('#world-menu').addEventListener('click', goToMenu);

mountTouchControls(hud);
mountTouchControls(portalScreen);
mountCharacterSelect(selectScreen, (character) => void play(character, afterSelect));

// The 2D world's clock (Philippine time, like the island's; the sky follows it in the game). Checked every
// few seconds, written only when the minute changes.
const worldTime = must<HTMLTimeElement>('#world-time');
let shownMinute = -1;
function tickWorldClock(): void {
  const minutes = clockMinutes();
  if (minutes === shownMinute) return;
  shownMinute = minutes;
  const time = formatClock(minutes);
  worldTime.dateTime = time.datetime;
  worldTime.textContent = time.text;
}
tickWorldClock();
window.setInterval(tickWorldClock, 5000);

// The title screen's backdrop: the world, loading right away behind it.
loadGame().catch((err) => console.error(err));
