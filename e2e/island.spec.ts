import { test, expect, type Page } from '@playwright/test';
import { enterWorld, hasHorizontalOverflow, islandState, islandView, openIsland, smallTouchTargets, state, teleport, trackProblems, type IslandState } from './helpers';

// The 3D enchanting island behind the portal (three.js, its own canvas next to the Phaser one),
// with the chosen character walking on it.

const island = async (page: Page): Promise<IslandState> => (await islandState(page))!;
const moved = (a: IslandState['character'], b: IslandState['character']) => Math.hypot(a.x - b.x, a.z - b.z);
/** Standing heights are block tops, stairs and slabs: whole or half blocks. */
const onSurface = (y: number) => Math.abs(y * 2 - Math.round(y * 2)) < 1e-6;
/**
 * Holds the movement keys that walk toward (x, z), relative to the camera, until `done` or the timeout.
 * Keys are camera-relative: forward is away from the camera (azimuth θ: forward = -(sin θ, cos θ)).
 */
async function walkToward(page: Page, x: number, z: number, done: () => Promise<boolean>, timeout = 60_000): Promise<void> {
  const end = Date.now() + timeout;
  let held: string[] = [];
  while (Date.now() < end && !(await done())) {
    const s = await islandState(page);
    if (!s) break; // the island closed
    const th = s.cameraAzimuth;
    let dx = x - s.character.x;
    let dz = z - s.character.z;
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    const forward = -dx * Math.sin(th) - dz * Math.cos(th);
    const right = dx * Math.cos(th) - dz * Math.sin(th);
    const keys = [forward > 0.38 && 'w', forward < -0.38 && 's', right > 0.38 && 'd', right < -0.38 && 'a'].filter((k): k is string => !!k);
    for (const k of held) if (!keys.includes(k)) await page.keyboard.up(k);
    for (const k of keys) if (!held.includes(k)) await page.keyboard.down(k);
    held = keys;
    await page.waitForTimeout(250);
  }
  for (const k of held) await page.keyboard.up(k);
}

/** A spot by the enchanting table (reached by walking up the stairs and the ring). */
const BY_THE_TABLE = [0.83, 4, -3.63] as const;
/** Software WebGL under parallel load can drop to a few frames per second; game time then runs slow. */
const GAME_TIME = { timeout: 30_000 };

test.describe('island', () => {
  test.setTimeout(120_000); // two WebGL contexts in software rendering

  test('loads the model with every texture, the character stands at the portal, Esc returns', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    const problems = trackProblems(page);
    await enterWorld(page);
    await openIsland(page);
    await expect(page.locator('#portal-title')).toBeFocused();
    await expect(page.locator('#island-view canvas')).toBeVisible();

    const s = await island(page);
    expect(s.missingTextures).toEqual([]);
    expect(s.notFound).toEqual([]);
    expect(s.glyphs).toBe(48);
    expect(s.flames).toBe(48);
    expect(s.particles).toBeGreaterThan(0);
    expect(s.lights).toBeLessThanOrEqual(10); // each point light costs on every pixel
    expect(s.shadows).toBe(true); // moon shadows on desktop
    expect(s.blocks).toBeGreaterThan(1000);
    expect(s.sounds.missing).toBe(0);
    expect(s.silhouette).toBe(false); // the arrival view is clear: no outline
    expect(s.character.animation).toBe('Idle');
    expect(onSurface(s.character.y)).toBe(true);
    expect(s.character.airborne).toBe(false);
    await page.screenshot({ path: 'test-results/screenshots/island.png' });

    // Dragging turns the camera and focuses the 3D view; walking keys keep working after the click
    // (they used to be lost with focus) and stop on release. They never reach the side-scroller here.
    const canvas = page.locator('#island-view canvas');
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await island(page)).cameraAzimuth).not.toBeCloseTo(s.cameraAzimuth, 2);
    await expect(canvas).toBeFocused();
    await page.keyboard.down('d');
    await expect.poll(async () => (await island(page)).character.animation, GAME_TIME).toBe('Walk');
    await page.keyboard.up('d');
    await expect.poll(async () => (await island(page)).character.animation, GAME_TIME).toBe('Idle');
    expect((await state(page)).portalState).toBe('away');

    await page.keyboard.press('Escape');
    await expect(page.locator('#portal-screen')).toBeHidden();
    await expect(page.locator('#hud-title')).toBeFocused();
    expect(await islandState(page)).toBeNull(); // disposed
    await expect(page.locator('#island-view canvas')).toHaveCount(0);

    // A second visit loads it again.
    await openIsland(page);
    await page.getByRole('button', { name: 'Main Menu' }).click(); // to the title screen, not the 2D world
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#portal-screen')).toBeHidden();
    await expect(page.locator('#hud')).toBeHidden();
    expect(await islandState(page)).toBeNull();
    expect(problems).toEqual([]);
  });

  test('walking: W and Space climb toward the table, Idle when stopped', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await openIsland(page);
    const start = (await island(page)).character;

    await page.keyboard.down('w');
    await expect.poll(async () => (await island(page)).character.animation).toBe('Walk');
    // The island rises toward the table in full blocks: no auto-jump, so holding Space hops up them.
    await page.keyboard.down(' ');
    await expect.poll(async () => (await island(page)).character.y, { timeout: 60_000 }).toBeGreaterThan(start.y + 1);
    await page.keyboard.up(' ');
    await page.keyboard.up('w');
    await expect.poll(async () => (await island(page)).character.airborne, GAME_TIME).toBe(false);
    expect(onSurface((await island(page)).character.y)).toBe(true);
    await expect.poll(async () => (await island(page)).character.animation).toBe('Idle');
    await page.screenshot({ path: 'test-results/screenshots/island-walk.png' });
  });

  test('walking back into the island portal returns to the 2D world', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    const problems = trackProblems(page);
    await enterWorld(page);
    await openIsland(page);
    const s = await island(page);
    expect(s.portalArmed).toBe(true); // arrived far enough out that it does not fire at once
    // The character arrives a few blocks in front of the portal: walk back up into its opening.
    const screen = page.locator('#portal-screen');
    await walkToward(page, s.portalAt!.x, s.portalAt!.z, () => screen.isHidden());
    await expect(screen).toBeHidden({ timeout: 10_000 });
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#hud-title')).toBeFocused();
    expect(await islandState(page)).toBeNull(); // disposed
    expect((await state(page)).portalState).toBe('idle');
    expect(problems).toEqual([]);
  });

  test('the book opens near the table and runes fly into it only then; it closes away from it; decor floats', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'covered on desktop');
    await enterWorld(page);
    await openIsland(page);
    let s = await island(page);
    expect(s.book).toEqual({ near: false, open: 0 }); // closed while nobody is near
    expect(s.glyphsFlying).toBe(0); // no runes while it is closed
    expect(s.runesVisible).toBe(0); // none shown either (resting runes used to hang frozen in the air)
    expect(s.floating).toBeGreaterThan(50); // hanging candles, end rods and glass panes, each its own piece
    expect(s.resting).toBeGreaterThan(0); // candles standing on the shelves stay put

    await teleport(page, ...BY_THE_TABLE);
    await expect.poll(async () => (await island(page)).book?.open, GAME_TIME).toBe(1);
    expect((await island(page)).book?.near).toBe(true);
    await expect.poll(async () => (await island(page)).glyphsFlying, GAME_TIME).toBeGreaterThan(0);
    await expect.poll(async () => (await island(page)).sounds.played, GAME_TIME).toContain('bookOpen');
    await page.screenshot({ path: 'test-results/screenshots/island-book.png' });

    await teleport(page, s.character.x, s.character.y + 1, s.character.z); // back where it arrived
    await expect.poll(async () => (await island(page)).book?.open, GAME_TIME).toBe(0);
    s = await island(page);
    expect(s.book?.near).toBe(false);
    expect(s.sounds.played).toContain('bookClose');
    // Runes in the air finish their trip into the book; no new ones start.
    await expect.poll(async () => (await island(page)).glyphsFlying, { timeout: 60_000 }).toBe(0);
  });

  test('zoomed out, the camera keeps its distance behind blocks', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'covered on desktop');
    test.setTimeout(240_000); // many frames of software WebGL at the widest view
    await enterWorld(page);
    await openIsland(page);
    await teleport(page, ...BY_THE_TABLE); // inside the ring of pillars and shelves
    await expect.poll(async () => (await island(page)).character.airborne, GAME_TIME).toBe(false);
    await page.locator('#island-view canvas').focus();
    for (let i = 0; i < 8; i++) await page.keyboard.press('-'); // 9 blocks / 1.2^6 is past the 26 limit
    await expect.poll(async () => (await island(page)).cameraDistance).toBeCloseTo(26, 1);
    // Turn around: pillars and leaves pass in front, the zoom stays.
    const canvas = page.locator('#island-view canvas');
    const box = (await canvas.boundingBox())!;
    for (let k = 0; k < 3; k++) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 240, box.y + box.height / 2 - 60, { steps: 2 });
      await page.mouse.up();
      expect((await island(page)).cameraDistance).toBeCloseTo(26, 1);
    }
    await page.screenshot({ path: 'test-results/screenshots/island-far.png' });
  });

  test('the outline shows only while blocks hide most of the character', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'covered on desktop');
    await enterWorld(page);
    await openIsland(page);
    let s = await island(page);
    expect(s.silhouette).toBe(false);
    expect(s.hiddenShare).toBeLessThan(0.5);
    // Right in front of a side column of the portal's obsidian frame, seen from behind the portal: hidden.
    const P = s.portalAt!;
    const out = Math.atan2(s.character.x - P.x, s.character.z - P.z); // azimuth from the portal toward the arrival
    await teleport(page, P.x + Math.cos(out) * 1.5 + Math.sin(out) * 0.8, s.character.y + 1, P.z - Math.sin(out) * 1.5 + Math.cos(out) * 0.8);
    await expect.poll(async () => (await island(page)).character.airborne, GAME_TIME).toBe(false);
    await islandView(page, out + Math.PI, 0.45 * Math.PI, 9);
    await expect.poll(async () => (await island(page)).silhouette, GAME_TIME).toBe(true);
    s = await island(page);
    expect(s.hiddenShare).toBeGreaterThanOrEqual(0.8);
    expect(s.runesVisible).toBe(0); // the outline's depth pass leaves hidden runes hidden
    await page.screenshot({ path: 'test-results/screenshots/island-outline.png' });

    // Same spot, seen from the open side: in full view, no outline.
    await islandView(page, out, 0.4 * Math.PI, 9);
    await expect.poll(async () => (await island(page)).silhouette, GAME_TIME).toBe(false);
    expect((await island(page)).hiddenShare).toBeLessThan(0.5);
    await page.screenshot({ path: 'test-results/screenshots/island-no-outline.png' });
  });

  test('lighting follows the island clock, shown top left in PHT (?time overrides it)', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'covered on desktop');
    await enterWorld(page, 'Female Builder', 'time=12:00');
    await openIsland(page);
    expect((await island(page)).timeOfDay).toEqual({ minutes: 720, phase: 'day' });
    await expect(page.locator('#island-view')).toHaveAttribute('aria-label', /in daylight/);
    const clock = page.locator('#island-time');
    await expect(clock).toHaveText('12:00 PM');
    await expect(page.locator('.island-clock')).toContainText('PHT');
    await expect(clock).toHaveAttribute('datetime', '12:00');
    await page.screenshot({ path: 'test-results/screenshots/island-day.png' });

    await enterWorld(page, 'Female Builder', 'time=23:00');
    await openIsland(page);
    expect((await island(page)).timeOfDay).toEqual({ minutes: 1380, phase: 'night' });
    await expect(page.locator('#island-view')).toHaveAttribute('aria-label', /at night/);
    await expect(clock).toHaveText('11:00 PM');
    await expect(clock).toHaveAttribute('datetime', '23:00');
  });

  test('sounds: footsteps by surface', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await openIsland(page);
    await page.keyboard.down('w');
    await expect.poll(async () => (await island(page)).sounds.played, GAME_TIME).toContain('grass'); // arrives on grass
    await page.keyboard.up('w');
  });

  test('sounds: ambience follows the clock (day wind and leaves, night fireflies and crickets)', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard; software WebGL is slow');
    test.setTimeout(240_000); // loads the 3D island (twice for the ambience); slow when the whole suite runs
    for (const [time, set, phase] of [['12:00', 'day', 'day'], ['23:00', 'night', 'night']] as const) {
      await enterWorld(page, 'Female Builder', `time=${time}`);
      await openIsland(page);
      expect((await island(page)).sounds.ambience).toBe(phase);
      await expect.poll(async () => (await island(page)).sounds.ambiencePlays, { timeout: 45_000 }).toBeGreaterThan(0);
      const sounds = (await island(page)).sounds;
      expect(sounds.missing).toBe(0);
      expect(sounds.ambienceLast).toBe(set);
      expect(sounds.played).toContain(`${set}Ambience`);
    }
  });

  test('intro: the instructions show while loading, then go into the help button; the title card comes and goes', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    // The title card is short: note when it shows (polling could miss it on a slow machine).
    await page.evaluate(() => {
      const title = document.getElementById('portal-title')!;
      new MutationObserver(() => {
        if (title.classList.contains('is-title') && !title.dataset.wasShown) {
          title.dataset.wasShown = 'true';
          title.dataset.shownAt = String(performance.now());
        }
        if (title.classList.contains('is-leaving') && !title.dataset.heldMs) {
          title.dataset.heldMs = String(Math.round(performance.now() - Number(title.dataset.shownAt)));
        }
      }).observe(title, { attributes: true, attributeFilter: ['class'] });
    });
    await page.getByRole('button', { name: 'Lapis and Lore' }).click();
    const guide = page.locator('#guide');
    await expect(page.locator('#island-intro')).toBeVisible({ timeout: 15_000 });
    await expect(guide).toBeVisible();
    await expect(guide.getByRole('heading', { name: 'How to Play' })).toBeVisible();
    await expect(page.locator('#portal-title')).toBeFocused();
    // It leaves by itself once loaded (at least 4 s after entering).
    await expect(page.locator('#island-intro')).toBeHidden({ timeout: 60_000 });
    await expect(guide).toBeHidden({ timeout: 5_000 });
    const title = page.locator('#portal-title');
    await expect(title).toHaveAttribute('data-was-shown', 'true', { timeout: 10_000 });
    // "Lapis and Lore": one accessible name, the letters split for the animation and hidden from screen readers.
    await expect(page.getByRole('heading', { name: 'Lapis and Lore', exact: true })).toBeAttached();
    await expect(title.locator('.title-letter')).toHaveCount('LapisandLore'.length);
    await expect(title).not.toHaveClass(/is-title/, { timeout: 15_000 }); // gone again: a heading for screen readers only
    // It lingers: about 5 s in full view before it starts to fade (it used to be gone after 3 s).
    expect(Number(await title.getAttribute('data-held-ms'))).toBeGreaterThanOrEqual(4500);

    // The help button shows the instructions again; Esc closes them first, then goes back.
    const help = page.getByRole('button', { name: 'How to Play' });
    await help.click();
    await expect(help).toHaveAttribute('aria-expanded', 'true');
    await expect(guide).toBeVisible();
    await expect(page.locator('#guide-title')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(guide).toBeHidden();
    await expect(help).toBeFocused();
    await expect(page.locator('#portal-screen')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#portal-screen')).toBeHidden();
  });

  test('settings: sound (the same setting shows in the 2D Settings panel), volume (remembered), reduce motion, shadows', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'covered on desktop');
    test.setTimeout(240_000);
    await enterWorld(page);
    await openIsland(page);
    const open = async () => {
      await page.getByRole('button', { name: 'Settings' }).click();
      await expect(page.locator('#settings')).toBeVisible();
    };
    await open();
    // On/off settings are switches (real checkboxes with role="switch"), grouped as Audio and Display.
    const sound = page.getByRole('switch', { name: 'Sound' });
    const volume = page.getByLabel('Volume');
    const motion = page.getByRole('switch', { name: 'Reduce Motion' });
    const shadows = page.getByRole('switch', { name: 'Shadows' });
    await expect(page.getByRole('group', { name: 'Audio' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Display' })).toBeVisible();
    await expect(sound).toBeChecked();
    await expect(motion).not.toBeChecked();
    await expect(shadows).toBeChecked(); // desktop default

    await volume.fill('40');
    await expect(page.locator('#setting-volume-value')).toHaveText('40%');
    await expect.poll(async () => (await island(page)).sounds.volume).toBeCloseTo(0.4);
    await sound.uncheck();
    await expect.poll(async () => (await island(page)).sounds.volume).toBe(0);

    await shadows.uncheck();
    await expect.poll(async () => (await island(page)).shadows).toBe(false);

    expect((await island(page)).particles).toBeGreaterThan(0);
    await motion.check();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    await expect.poll(async () => (await island(page)).particles).toBe(0);
    await motion.uncheck();
    await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'reduce');

    // Back in the 2D world: its Settings panel shows the same setting.
    await page.keyboard.press('Escape'); // closes the panel
    await page.keyboard.press('Escape'); // goes back
    await expect(page.locator('#hud')).toBeVisible();
    await open();
    await expect(sound).not.toBeChecked();
    await expect(volume).toHaveValue('40');
    await page.keyboard.press('Escape');

    // A fresh visit remembers the choices.
    await enterWorld(page);
    await openIsland(page);
    await open();
    await expect(volume).toHaveValue('40');
    await expect(sound).not.toBeChecked();
    await expect(shadows).not.toBeChecked();
  });

  test('Space jumps and lands; Space on a focused button presses the button instead', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await openIsland(page);
    const start = (await island(page)).character;
    let highest = start.y;
    await page.keyboard.down(' ');
    await expect
      .poll(async () => {
        highest = Math.max(highest, (await island(page)).character.y);
        return highest;
      }, GAME_TIME)
      .toBeGreaterThan(start.y + 0.3);
    await page.keyboard.up(' ');
    await expect.poll(async () => (await island(page)).character.airborne, GAME_TIME).toBe(false);
    expect((await island(page)).character.y).toBeCloseTo(start.y); // landed where it stood

    await page.getByRole('button', { name: 'Main Menu' }).focus();
    await page.keyboard.press(' ');
    await expect(page.locator('#portal-screen')).toBeHidden();
    await expect(page.locator('#title-screen')).toBeVisible(); // Main Menu: the title screen
  });

  test('going back before it finished loading leaves nothing behind', async ({ page }) => {
    await enterWorld(page);
    await page.getByRole('button', { name: 'Lapis and Lore' }).click();
    // The 2D HUD has a Main Menu button too, until the portal screen takes over.
    await expect(page.locator('#portal-screen')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Main Menu' }).click();
    await expect(page.locator('#title-screen')).toBeVisible();
    await page.waitForTimeout(8_000); // let a late load finish
    expect(await islandState(page)).toBeNull();
    await expect(page.locator('#island-view canvas')).toHaveCount(0);
  });

  test('reduced motion: no particles, no camera easing', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enterWorld(page);
    await openIsland(page);
    const s = await island(page);
    expect(s.particles).toBe(0);
    expect(s.damping).toBe(false);
    expect(s.glyphsFlying).toBe(0); // runes hold still
    expect(s.runesVisible).toBe(s.glyphs); // shown at rest around the book instead
    // The book still opens near the table, at once.
    await teleport(page, ...BY_THE_TABLE);
    await expect.poll(async () => (await island(page)).book?.open, GAME_TIME).toBe(1);
  });

  test('touch: the d-pad walks, the layout fits the phone', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await enterWorld(page);
    await openIsland(page);
    expect(await hasHorizontalOverflow(page)).toBe(false);
    expect(await smallTouchTargets(page, '#portal-screen')).toEqual([]);
    expect((await island(page)).shadows).toBe(false); // phones skip the shadows by default
    // Help shows the touch instructions (not the keys), inside the screen.
    await page.getByRole('button', { name: 'How to Play' }).tap();
    const section = page.locator('#guide .guide-section[data-for="island"]');
    await expect(section).toBeVisible();
    await expect(page.locator('#guide .guide-section[data-for="world"]')).toBeHidden();
    await expect(section.locator('.guide-touch')).toBeVisible();
    await expect(section.locator('.guide-keys')).toBeHidden();
    expect(await hasHorizontalOverflow(page)).toBe(false);
    await page.getByRole('button', { name: 'How to Play' }).tap();
    await expect(page.locator('#guide')).toBeHidden();

    const forward = page.getByRole('button', { name: 'Walk Forward' });
    await expect(forward).toBeVisible();
    const start = (await island(page)).character;
    await forward.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    await expect.poll(async () => moved(start, (await island(page)).character), { timeout: 30_000 }).toBeGreaterThan(0.5);
    expect((await island(page)).character.animation).toBe('Walk');
    await forward.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    await expect.poll(async () => (await island(page)).character.animation).toBe('Idle');

    // Jump: a large touch button; holding it jumps.
    const jump = page.getByRole('button', { name: 'Jump' });
    await expect(jump).toBeVisible();
    const ground = (await island(page)).character.y;
    let highest = ground;
    await jump.dispatchEvent('pointerdown', { pointerId: 2, pointerType: 'touch', isPrimary: false });
    await expect
      .poll(async () => {
        highest = Math.max(highest, (await island(page)).character.y);
        return highest;
      }, { timeout: 30_000 })
      .toBeGreaterThan(ground + 0.3);
    await jump.dispatchEvent('pointerup', { pointerId: 2, pointerType: 'touch', isPrimary: false });
    await page.screenshot({ path: 'test-results/screenshots/island-mobile.png' });
  });
});
