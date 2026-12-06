import { expect, type Page } from '@playwright/test';

export const WIDTHS = [320, 375, 768, 1024, 1440];
export const FOCUS_RING_COLOR = 'rgb(255, 222, 59)'; // --focus-outer

export interface GameState {
  /** The chosen character's id; null on the title screen (the world runs behind it without a player). */
  character: string | null;
  /** null while there is no player (title screen). */
  playerX: number | null;
  sprinting: boolean;
  facingLeft: boolean;
  anim: string | null;
  missingTextures: string[];
  zoom: number;
  cameraLerp: number;
  scrollX: number;
  /** Camera top in world px: worldTop over the world, skyTop (one view higher) in the title screen's sky view. */
  cameraScrollY: number;
  worldTop: number;
  skyTop: number;
  /** The camera is gliding down from the sky to the new player (the HUD waits for it). */
  gliding: boolean;
  /** Where the portal's "Lapis and Lore" sign goes, in CSS px over #game (last values sent to the UI). */
  portalAnchor: { visible: boolean; onScreen: boolean; x: number; y: number; viewWidth: number; zoom: number };
  /** The enchanted book over the portal (y: its bottom edge, world px); moving: bobbing and shimmering. */
  portalBook: { shown: boolean; y: number; moving: boolean } | null;
  gameSize: { width: number; height: number };
  muted: boolean;
  layers: { id: string; scroll: number; offset: number }[];
  backdrop: { id: string; loaded: boolean; tileX: number | null }[];
  /** The 2D sky by the clock (Philippine time, or ?time=HH:MM): x is in view px, y in world px. null while loading. */
  sky: {
    phase: 'night' | 'dawn' | 'day' | 'dusk';
    minutes: number;
    /** Gradient color at the top, '#rrggbb'. */
    top: string;
    /** Star opacity, 0..1. */
    stars: number;
    sun: { visible: boolean; x: number; y: number };
    moon: { visible: boolean; x: number; y: number };
    /** Lantern glow strength, 0..1. */
    lanterns: number;
  } | null;
  /** The world's end fades into black from fadeStartX; the player stops at walkLimitX (world px). null while loading. */
  fadeStartX: number | null;
  walkLimitX: number | null;
  portalX: number;
  /** The Brewing Guide portal (coming soon): its x (world px), whether the player is near, and its sign's anchor. */
  brewing: { x: number; near: boolean; anchor: GameState['portalAnchor'] } | null;
  portalNear: boolean;
  portalState: 'idle' | 'entering' | 'away';
  cameraFaded: boolean;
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

/** The title screen is up and the world (its backdrop) has started. */
export async function waitForTitle(page: Page): Promise<void> {
  await expect(page.locator('#loader')).toBeHidden({ timeout: 20_000 }); // the loading screen leaves (at once under ?e2e)
  await expect(page.locator('#title-screen')).toBeVisible();
  await page.waitForFunction(() => (window as unknown as { __craftside?: { state: () => unknown } }).__craftside?.state(), undefined, { timeout: 20_000 });
}

/** Opens the page on the title screen. `query`: more URL parameters, e.g. 'time=12:00' (the island's clock). */
export async function gotoTitle(page: Page, query = ''): Promise<void> {
  await page.goto(`/?e2e${query ? `&${query}` : ''}`);
  await waitForTitle(page);
}

/** Chooses a character on the select screen by name. Only the avatars show (the name is the radio's hidden label), so the card is clicked. */
export async function pickCharacter(page: Page, name: string): Promise<void> {
  const id = await page.getByRole('radio', { name, exact: true }).getAttribute('id');
  await page.locator(`label[for="${id}"]`).click();
}

/** Title screen, then Play: the character select screen. */
export async function gotoSelect(page: Page, query = ''): Promise<void> {
  await gotoTitle(page, query);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.locator('#select-screen')).toBeVisible();
}

/** Title screen, Play, a character, Enter the World; waits until the 2D HUD shows. */
export async function enterWorld(page: Page, name = 'Female Builder', query = ''): Promise<void> {
  await gotoTitle(page, query);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await pickCharacter(page, name);
  await page.getByRole('button', { name: 'Enter the World' }).click();
  // The character is added to the already running world, then the camera glides down from the sky (about
  // 2.5 s; WebGL runs in software in headless Chromium): allow time.
  await expect(page.locator('#hud')).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => (window as unknown as { __craftside?: { state: () => { playerX: number | null } } }).__craftside?.state().playerX != null);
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
  sprinting: boolean;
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
  /** The outline through blocks is on (only while most of the character is hidden from the camera). */
  silhouette: boolean;
  /** Share of the character hidden behind blocks, as the camera sees it (0..1, smoothed). */
  hiddenShare: number;
  /** Rune meshes shown (0 while the book is closed; all of them, still, under reduced motion). */
  runesVisible: number;
  /** Missing sound files, and the last sounds played (step sounds by surface: grass, wood, stone). */
  sounds: { missing: number; played: string[]; volume: number; ambience: 'night' | 'dawn' | 'day' | 'dusk'; ambiencePlays: number; ambienceLast: 'day' | 'night' | null };
}

type IslandHook = {
  state: () => IslandState;
  teleport: (x: number, y: number, z: number) => void;
  view: (theta: number, phi: number, radius: number) => void;
};

/** 3D island state on ?e2e pages (see src/world3d/start.ts); null when the island is not open. */
export const islandState = (page: Page): Promise<IslandState | null> =>
  page.evaluate(() => (window as unknown as { __craftsideIsland?: IslandHook }).__craftsideIsland?.state() ?? null);

/** Puts the character somewhere on the island (?e2e only); it lands on the first surface below. */
export const teleport = (page: Page, x: number, y: number, z: number): Promise<void> =>
  page.evaluate(([x, y, z]) => (window as unknown as { __craftsideIsland: IslandHook }).__craftsideIsland.teleport(x, y, z), [x, y, z]);

/** Puts the island's camera around the character (?e2e only): azimuth and polar angle in radians, distance in blocks. */
export const islandView = (page: Page, theta: number, phi: number, radius: number): Promise<void> =>
  page.evaluate(([t, p, r]) => (window as unknown as { __craftsideIsland: IslandHook }).__craftsideIsland.view(t, p, r), [theta, phi, radius]);

/** The portal's "Lapis and Lore" sign in the 2D world (a button over the portal's book). */
export const portalSign = (page: Page) => page.locator('#hud').getByRole('button', { name: 'Lapis and Lore' });

/** Opens the portal with its sign and waits until the island renders (software WebGL: slow). */
export async function openIsland(page: Page): Promise<void> {
  await portalSign(page).click();
  await waitForIsland(page);
}

/** The island screen is open: waits for it to render and skips the intro. */
export async function waitForIsland(page: Page): Promise<void> {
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
  await expect(page.locator('#guide')).toBeHidden();
}
