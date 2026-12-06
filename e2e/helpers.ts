import { expect, type Page } from '@playwright/test';

export const WIDTHS = [320, 375, 768, 1024, 1440];
export const FOCUS_RING_COLOR = 'rgb(255, 222, 59)'; // --focus-outer

export interface GameState {
  playerX: number;
  facingLeft: boolean;
  anim: string | null;
  missingTextures: string[];
  zoom: number;
  cameraLerp: number;
  scrollX: number;
  gameSize: { width: number; height: number };
  muted: boolean;
  layers: { id: string; scroll: number; offset: number }[];
  backdrop: { id: string; loaded: boolean; tileX: number | null }[];
  portalX: number;
  portalNear: boolean;
  portalState: 'idle' | 'entering' | 'away';
  portalAnimating: boolean;
  /** Current swirl frame (0 when still). */
  portalFrame: number;
  portalSparks: boolean;
  soundsMissing: number;
  soundsPlayed: string[];
}

/** Collects console errors, page errors, and requests that leave the page origin. */
export function trackProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1') problems.push(`external request: ${r.url()}`);
  });
  return problems;
}

/** Visible interactive elements smaller than 44x44, by text and size. */
export async function smallTouchTargets(page: Page, scope = 'body'): Promise<string[]> {
  return page.evaluate(
    (sel) =>
      [...document.querySelectorAll<HTMLElement>(`${sel} :is(button, a[href], summary, [role="button"], label)`)]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          // visibilityProperty: closed panels are visibility:hidden, not display:none
          // Rounded like the report below, so sub-pixel boxes (43.99) don't flake.
          const w = Math.round(r.width);
          const h = Math.round(r.height);
          return el.checkVisibility({ visibilityProperty: true }) && w > 1 && h > 1 && (w < 44 || h < 44);
        })
        .map((el) => {
          const r = el.getBoundingClientRect();
          const name = el.getAttribute('aria-label') ?? (el.textContent ?? '').trim().slice(0, 40);
          return `${name} (${Math.round(r.width)}x${Math.round(r.height)})`;
        }),
    scope,
  );
}

export async function hasHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
}

/** Game state exposed on ?e2e pages (see src/game/start.ts). */
export const state = (page: Page): Promise<GameState> =>
  page.evaluate(() => (window as unknown as { __craftside: { state: () => GameState } }).__craftside.state());

/** `query`: more URL parameters, e.g. 'time=12:00' (the island's clock). */
export async function enterWorld(page: Page, name = 'Female Builder', query = ''): Promise<void> {
  await page.goto(`/?e2e${query ? `&${query}` : ''}`);
  await page.getByText(name, { exact: true }).click();
  await page.getByRole('button', { name: 'Enter the World' }).click();
  // Phaser loads after the choice and WebGL runs in software in headless Chromium: allow time.
  await expect(page.locator('#hud')).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => (window as unknown as { __craftside?: { state: () => unknown } }).__craftside?.state());
}

export interface IslandState {
  missingTextures: string[];
  notFound: string[];
  glyphs: number;
  flames: number;
  lights: number;
  /** Sun and moon shadows (desktop only). */
  shadows: boolean;
  particles: number;
  damping: boolean;
  frames: number;
  cameraAzimuth: number;
  cameraDistance: number;
  blocks: number;
  character: { x: number; y: number; z: number; animation: 'Idle' | 'Walk' | null; airborne: boolean };
  /** Runes in the air, flying from the shelves into the open book (0 while it is closed and under reduced motion). */
  glyphsFlying: number;
  /** Decor pieces hanging in the air that move (candles, end rods, glass), and those standing on a block (still). */
  floating: number;
  resting: number;
  book: { near: boolean; open: number } | null;
  bookAt: { x: number; y: number; z: number };
  portalAt: { x: number; y: number; z: number } | null;
  portalArmed: boolean;
  /** The island's clock (Philippine time, or ?time=HH:MM). */
  timeOfDay: { minutes: number; phase: 'night' | 'dawn' | 'day' | 'dusk' };
  silhouette: boolean;
  /** Missing sound files, and the last sounds played (step sounds by surface: grass, wood, stone). */
  sounds: { missing: number; played: string[]; volume: number };
}

type IslandHook = { state: () => IslandState; teleport: (x: number, y: number, z: number) => void };

/** 3D island state on ?e2e pages (see src/world3d/start.ts); null when the island is not open. */
export const islandState = (page: Page): Promise<IslandState | null> =>
  page.evaluate(() => (window as unknown as { __craftsideIsland?: IslandHook }).__craftsideIsland?.state() ?? null);

/** Puts the character somewhere on the island (?e2e only); it lands on the first surface below. */
export const teleport = (page: Page, x: number, y: number, z: number): Promise<void> =>
  page.evaluate(([x, y, z]) => (window as unknown as { __craftsideIsland: IslandHook }).__craftsideIsland.teleport(x, y, z), [x, y, z]);

/** Opens the portal with the HUD button and waits until the island renders (software WebGL: slow). */
export async function openIsland(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Lapis and Lore' }).click();
  // The 2D portal plays its entry first, at the game's frame rate (slow under parallel software WebGL).
  await expect(page.locator('#portal-screen')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await islandState(page))?.frames ?? 0, { timeout: 60_000 }).toBeGreaterThan(2);
  await expect(page.locator('#island-status')).toBeEmpty();
  await skipIntro(page);
}

/** Once loaded, any key skips the rest of the intro (Shift does nothing else); waits until the view is clear. */
export async function skipIntro(page: Page): Promise<void> {
  await page.keyboard.press('Shift');
  await expect(page.locator('#island-intro')).toBeHidden({ timeout: 15_000 });
  await expect(page.locator('#island-guide')).toBeHidden();
}
