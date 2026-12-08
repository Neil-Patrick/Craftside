import './styles/panel.css';
import './styles/select.css';
import './styles/hud.css';
import './styles/island.css';
import './styles/panels.css';
import './styles/title.css';
import './styles/enchanting.css';

import { emit, on, type BridgeEvents } from './bridge';
import { INTERACTABLES, PORTAL_GUIDE_ONLY, type InteractableId } from './content/interactables';
import { ISLAND_ENABLED } from './device';
import { type CharacterDef } from './data/characters';
import { virtualInput } from './input-state';
import { prefersReducedMotion } from './motion'; // also marks <html data-motion> for the CSS before anything is shown
import { ISLAND_DESCRIPTION } from './content/island';
import type { DayPhase } from './data/island';
import { getSetting, setSetting } from './settings';
import { clockMinutes, formatClock } from './time';
import { mountTouchControls, syncSprintButtons } from './ui/controls';
import { mountEnchanting } from './ui/enchanting';
import { mountIslandHud } from './ui/island-hud';
import { mountLoader } from './ui/loader';
import { mountWelcome } from './ui/welcome';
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
const portalSign = must<HTMLButtonElement>('#portal-sign');
const brewingSign = must('#brewing-sign');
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
// Phones and tablets have no 3D island (src/device.ts); the CSS hides what belongs to it.
if (!ISLAND_ENABLED) document.documentElement.dataset.island = 'off';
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
splitTitle(portalSign, 6);
splitTitle(brewingSign, 6);

const place = () => ui.dataset.place as Place;
function setPlace(next: Place): void {
  panels.close(false);
  ui.dataset.place = next;
}

// Ways to use the portal: E and clicking it (handled by the game), the prompt, and its sign.
const use = (id: InteractableId) => emit('interact', { id });
/** What the overlay says about an interactable (the portal opens the guide on phones and tablets). */
const textFor = (id: InteractableId) => (id === 'portal' && !ISLAND_ENABLED ? PORTAL_GUIDE_ONLY : INTERACTABLES[id]);
// Phones and tablets: the portal opens the Enchanting Guide instead of the 3D island.
on('portal:guide', () => openEnchanting());
portalSign.addEventListener('click', () => use('portal'));

// The "Lapis and Lore" sign stands over the portal's book, sized to the world's pixels (CSS: .portal-sign). While
// the portal is out of view the sign is hidden from sight but stays focusable (is-offscreen): the keyboard and
// screen-reader route to the portal from anywhere; it shows at the nearest edge of the screen only while focused.
// The red "Coming Soon" sign over the Brewing Guide portal is not a button and simply hides while its portal is out of view.
function placeSign(sign: HTMLElement, { x, y, viewWidth, zoom }: BridgeEvents['portal:anchor']): void {
  const style = sign.style;
  style.setProperty('--anchor-x', `${x}px`);
  style.setProperty('--anchor-y', `${y}px`);
  style.setProperty('--view-width', `${viewWidth}px`);
  style.setProperty('--world-zoom', String(zoom));
}
on('portal:anchor', (anchor) => {
  if (anchor.id === 'brewing') {
    brewingSign.hidden = !anchor.visible || !anchor.onScreen;
    if (!brewingSign.hidden) placeSign(brewingSign, anchor);
  } else {
    portalSign.hidden = !anchor.visible;
    portalSign.classList.toggle('is-offscreen', !anchor.onScreen);
    if (anchor.visible) placeSign(portalSign, anchor);
  }
});

// Trying something that is not open yet: its sign shakes once (not under reduced motion).
on('interact:denied', ({ id }) => {
  if (id !== 'brewing' || prefersReducedMotion()) return;
  brewingSign.classList.remove('is-shaking');
  void brewingSign.offsetWidth; // restart the animation
  brewingSign.classList.add('is-shaking');
});
brewingSign.addEventListener('animationend', (e) => {
  if (e.animationName === 'sign-shake') brewingSign.classList.remove('is-shaking');
});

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
    promptKeys.textContent = textFor(id).keys;
    promptTouch.textContent = textFor(id).touch;
  }
  prompt.hidden = false;
  // Centered over the thing, kept inside the screen (CSS: .interact-prompt).
  prompt.style.setProperty('--prompt-x', `${x}px`);
  prompt.style.setProperty('--prompt-y', `${y}px`);
});
on('interactable:near', ({ id, near }) => {
  if (near) announcer.textContent = textFor(id).nearby;
  else if (announcer.textContent === textFor(id).nearby) announcer.textContent = '';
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

on('portal:enter', () => {
  // Only from the world; anything else is a stray way in: close the portal again.
  if (place() !== 'world') {
    emit('portal:return');
    return;
  }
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

// Q anywhere in the world or on the island: opens the enchanting guide (no table needed), or closes it. Not
// over the island's intro (that key skips the intro instead), nor while typing in a field.
const islandIntro = must('#island-intro');
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'q' || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (enchanting.isOpen) {
    e.preventDefault();
    enchanting.close();
    return;
  }
  const where = place();
  if ((where !== 'world' && where !== 'island') || isField(e.target)) return;
  if (where === 'island' && !islandIntro.hidden) return;
  e.preventDefault();
  openEnchanting();
});
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-open-enchanting]')) {
  button.addEventListener('click', () => {
    if (place() === 'island' && !islandIntro.hidden) return; // the instructions come first
    openEnchanting(button);
  });
}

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
/** Set while the world waits for the chosen character: shows the world (HUD) once it is ready. */
let entering = false;

function onWorldReady(): void {
  status.textContent = '';
  if (!entering) return;
  entering = false;
  setPlace('world');
  hud.hidden = false;
  hudTitle.focus();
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

/** Into the world with this character (remembered for the select screen). */
async function play(character: CharacterDef): Promise<void> {
  chosen = character;
  setSetting('character', character.id);
  titleScreen.hidden = true;
  selectScreen.hidden = true;
  status.textContent = 'Loading the world…';
  try {
    entering = true;
    (await loadGame()).setCharacter(character);
    status.textContent = ''; // loaded: the camera glides down to the character now (onWorldReady follows)
  } catch (err) {
    status.textContent = 'The world could not be loaded. Reload the page to try again.';
    console.error(err);
  }
}

/** Character select; after choosing, into the world. */
function showSelect(): void {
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
  entering = false;
  if (chosen) void loadGame().then((g) => g.setCharacter(null));
  titleLogo.focus();
}

must('#title-play').addEventListener('click', showSelect);
must('#select-back').addEventListener('click', goToMenu);
must('#world-menu').addEventListener('click', goToMenu);

mountTouchControls(hud);
mountCharacterSelect(selectScreen, (character) => void play(character));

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
const worldLoaded = loadGame();
worldLoaded.catch((err) => console.error(err));
// The loading screen (index.html) leaves once the world is up (and its minimum time has passed), then focus goes to the logo.
mountLoader(worldLoaded, titleLogo, mountWelcome(must<HTMLDialogElement>('#welcome'), titleLogo));
