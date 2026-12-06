import Phaser from 'phaser';
import { on } from '../bridge';
import type { CharacterDef } from '../data/characters';
import { WORLD, worldSize } from '../data/world';
import { cssVar } from '../ui/dom';
import { WorldScene } from './WorldScene';

/** At least this many tiles stay visible across the screen, even on narrow phones. */
const MIN_VISIBLE_TILES = 10;
/** On short screens, zoom 2 is allowed if this share of the world's height still fits (the sky crops first). */
const MIN_VISIBLE_HEIGHT_SHARE = 0.8;

/**
 * Whole-number zoom: the largest that fits the world's height, keeping MIN_VISIBLE_TILES across.
 * The game renders at world resolution and the canvas is enlarged by `zoom` in CSS
 * (image-rendering: pixelated), so every texture pixel becomes an equal square.
 */
export function fitZoom(viewW: number, viewH: number) {
  const w = Math.max(1, viewW);
  const h = Math.max(1, viewH);
  const worldH = worldSize(WORLD).height;
  let byHeight = Math.floor(h / worldH);
  if (byHeight < 2 && h >= 2 * worldH * MIN_VISIBLE_HEIGHT_SHARE) byHeight = 2;
  const byWidth = Math.floor(w / (MIN_VISIBLE_TILES * WORLD.tileSize));
  const zoom = Math.max(1, Math.min(byHeight, byWidth));
  return { zoom, width: Math.ceil(w / zoom), height: Math.ceil(h / zoom) };
}

const fit = (parent: HTMLElement) => fitZoom(parent.clientWidth, parent.clientHeight);

export interface GameHandle {
  /** The player for this character, or none (the title screen's backdrop). onReady runs again when done. */
  setCharacter(character: CharacterDef | null): void;
  /** Stops the game and removes the canvas. */
  destroy(): void;
}

/** Starts the world without a player (the title screen's backdrop); onReady runs once it is shown. */
export function startGame(parent: HTMLElement, onReady: () => void): GameHandle {
  const size = fit(parent);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    banner: false,
    backgroundColor: cssVar('--color-world-bg'),
    pixelArt: true,
    scale: { mode: Phaser.Scale.NONE, width: size.width, height: size.height, zoom: size.zoom },
  });
  game.scene.add('world', WorldScene, true, { character: null, onReady });
  const scene = () => game.scene.getScene('world') as WorldScene | null;

  const observer = new ResizeObserver(() => {
    const next = fit(parent);
    game.scale.setZoom(next.zoom);
    game.scale.resize(next.width, next.height);
    // Phaser 4.2.1 skips the CSS size update when zoom is 1, leaving the previous zoom's size.
    game.canvas.style.width = `${next.width * next.zoom}px`;
    game.canvas.style.height = `${next.height * next.zoom}px`;
  });
  observer.observe(parent);

  // Behind the portal the 3D island has the screen: the game stops rendering until the player returns.
  // (Registered before the scene's own portal:return handler, so the game is awake when that runs.)
  const offEnter = on('portal:enter', () => game.loop.sleep());
  const offReturn = on('portal:return', () => game.loop.wake());

  // Automated UI checks open the page with ?e2e to read game state.
  const e2e = new URLSearchParams(window.location.search).has('e2e');
  const hook = window as unknown as { __craftside?: { state: () => unknown } };
  if (e2e) hook.__craftside = { state: () => scene()?.debugState?.() ?? null };

  return {
    setCharacter(character) {
      scene()?.setCharacter(character);
    },
    destroy() {
      observer.disconnect();
      offEnter();
      offReturn();
      game.destroy(true);
      if (e2e) hook.__craftside = { state: () => null };
    },
  };
}
