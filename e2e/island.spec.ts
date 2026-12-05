import { test, expect, type Page } from '@playwright/test';
import { enterWorld, hasHorizontalOverflow, islandState, openIsland, smallTouchTargets, state, trackProblems, type IslandState } from './helpers';

// The 3D enchanting island behind the portal (three.js, its own canvas next to the Phaser one),
// with the chosen character walking on it.

const island = async (page: Page): Promise<IslandState> => (await islandState(page))!;
const moved = (a: IslandState['character'], b: IslandState['character']) => Math.hypot(a.x - b.x, a.z - b.z);
/** Standing heights are block tops, stairs and slabs: whole or half blocks. */
const onSurface = (y: number) => Math.abs(y * 2 - Math.round(y * 2)) < 1e-6;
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
    await page.getByRole('button', { name: 'Back through the portal' }).click();
    await expect(page.locator('#hud')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('walking: W and Space climb toward the table, the portal is a wall, Idle when stopped', async ({ page }, testInfo) => {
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

    // Back the way it came, for long enough to reach the portal or the island's edge: both stop it.
    // (The island's blocks reach z = -16.5 on the portal side; the character is 0.3 wide.)
    const before = (await island(page)).character;
    await page.keyboard.down('s');
    await page.waitForTimeout(12_000);
    await page.keyboard.up('s');
    const after = (await island(page)).character;
    expect(moved(before, after)).toBeGreaterThan(1);
    expect(after.y).toBeGreaterThanOrEqual(start.y); // never dropped off the island (its lowest walkable ring)
    expect(after.z).toBeGreaterThanOrEqual(-16.5 + 0.3 - 0.01); // still on the island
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

    await page.getByRole('button', { name: 'Back through the portal' }).focus();
    await page.keyboard.press(' ');
    await expect(page.locator('#portal-screen')).toBeHidden();
  });

  test('going back before it finished loading leaves nothing behind', async ({ page }) => {
    await enterWorld(page);
    await page.getByRole('button', { name: 'Enter portal' }).click();
    await page.getByRole('button', { name: 'Back through the portal' }).click();
    await expect(page.locator('#hud')).toBeVisible();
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
  });

  test('touch: the d-pad walks, the layout fits the phone', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await enterWorld(page);
    await openIsland(page);
    expect(await hasHorizontalOverflow(page)).toBe(false);
    expect(await smallTouchTargets(page, '#portal-screen')).toEqual([]);
    await expect(page.locator('.island-help .hint-touch')).toBeVisible();
    expect((await island(page)).shadows).toBe(false); // phones skip the moon shadows

    const forward = page.getByRole('button', { name: 'Walk forward' });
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
