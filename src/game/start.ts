import Phaser from 'phaser';
import type { CharacterDef } from '../data/characters';
import { ROOM, roomSize } from '../data/room';
import { cssVar } from '../ui/dom';
import { RoomScene } from './RoomScene';

/** At least this many tiles stay visible across the screen, even on narrow phones. */
const MIN_VISIBLE_TILES = 10;
/** On short screens, zoom 2 is allowed if this share of the room's height still fits (ceiling crops first). */
const MIN_VISIBLE_HEIGHT_SHARE = 0.8;

/**
 * Whole-number zoom: the largest that fits the room's height, keeping MIN_VISIBLE_TILES across.
 * The game renders at world resolution and the canvas is enlarged by `zoom` in CSS
 * (image-rendering: pixelated), so every texture pixel becomes an equal square.
 */
export function fitZoom(viewW: number, viewH: number) {
  const w = Math.max(1, viewW);
  const h = Math.max(1, viewH);
  const roomH = roomSize(ROOM).height;
  let byHeight = Math.floor(h / roomH);
  if (byHeight < 2 && h >= 2 * roomH * MIN_VISIBLE_HEIGHT_SHARE) byHeight = 2;
  const byWidth = Math.floor(w / (MIN_VISIBLE_TILES * ROOM.tileSize));
  const zoom = Math.max(1, Math.min(byHeight, byWidth));
  return { zoom, width: Math.ceil(w / zoom), height: Math.ceil(h / zoom) };
}

const fit = (parent: HTMLElement) => fitZoom(parent.clientWidth, parent.clientHeight);

/** Starts the room. Returns a function that stops it and removes the canvas (leaving through the door). */
export function startGame(parent: HTMLElement, character: CharacterDef, onReady: () => void): () => void {
  const size = fit(parent);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    banner: false,
    backgroundColor: cssVar('--color-world-bg'),
    pixelArt: true,
    scale: { mode: Phaser.Scale.NONE, width: size.width, height: size.height, zoom: size.zoom },
  });
  game.scene.add('room', RoomScene, true, { character, onReady });

  const observer = new ResizeObserver(() => {
    const next = fit(parent);
    game.scale.setZoom(next.zoom);
    game.scale.resize(next.width, next.height);
    // Phaser 4.2.1 skips the CSS size update when zoom is 1, leaving the previous zoom's size.
    game.canvas.style.width = `${next.width * next.zoom}px`;
    game.canvas.style.height = `${next.height * next.zoom}px`;
  });
  observer.observe(parent);

  // Automated UI checks open the page with ?e2e to read game state.
  const e2e = new URLSearchParams(window.location.search).has('e2e');
  const hook = window as unknown as { __craftside?: { state: () => unknown } };
  if (e2e) hook.__craftside = { state: () => (game.scene.getScene('room') as RoomScene | null)?.debugState?.() ?? null };

  return () => {
    observer.disconnect();
    game.destroy(true);
    if (e2e) hook.__craftside = { state: () => null };
  };
}
