import { test, expect, type Page } from '@playwright/test';
import { enterWorld, hasHorizontalOverflow, islandState, openIsland, smallTouchTargets, state, trackProblems, type IslandState } from './helpers';

// The 3D enchanting island behind the portal (three.js, its own canvas next to the Phaser one),
// with the chosen character walking on it.

const island = async (page: Page): Promise<IslandState> => (await islandState(page))!;
const moved = (a: IslandState['character'], b: IslandState['character']) => Math.hypot(a.x - b.x, a.z - b.z);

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
    expect(s.blocks).toBeGreaterThan(1000);
    expect(s.character.animation).toBe('Idle');
    expect((((s.character.y % 1) + 1) % 1)).toBeCloseTo(0.5); // standing on top of a block (block tops are at n + 0.5)
    await page.screenshot({ path: 'test-results/screenshots/island.png' });

    // Q/R turn the camera; walking keys never reach the side-scroller here.
    await page.keyboard.press('r');
    await page.keyboard.press('r');
    await expect.poll(async () => (await island(page)).cameraAzimuth).not.toBeCloseTo(s.cameraAzimuth, 2);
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

  test('walking: W walks toward the table and climbs, the portal is a wall, Idle when stopped', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await openIsland(page);
    const start = (await island(page)).character;

    await page.keyboard.down('w');
    await expect.poll(async () => (await island(page)).character.animation).toBe('Walk');
    // The island rises toward the table: single blocks are stepped up automatically.
    await expect.poll(async () => (await island(page)).character.y, { timeout: 60_000 }).toBeGreaterThan(start.y + 1);
    await page.keyboard.up('w');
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

    const forward = page.getByRole('button', { name: 'Walk forward' });
    await expect(forward).toBeVisible();
    const start = (await island(page)).character;
    await forward.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    await expect.poll(async () => moved(start, (await island(page)).character), { timeout: 30_000 }).toBeGreaterThan(0.5);
    expect((await island(page)).character.animation).toBe('Walk');
    await forward.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    await expect.poll(async () => (await island(page)).character.animation).toBe('Idle');
    await page.screenshot({ path: 'test-results/screenshots/island-mobile.png' });
  });
});
