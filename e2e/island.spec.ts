import { test, expect } from '@playwright/test';
import { enterWorld, hasHorizontalOverflow, islandState, openIsland, smallTouchTargets, state, trackProblems } from './helpers';

// The 3D enchanting island behind the portal (three.js, its own canvas next to the Phaser one).
test.describe('island', () => {
  test.setTimeout(120_000); // two WebGL contexts in software rendering

  test('loads the model with every texture, effects run, keys look around, Esc returns', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    const problems = trackProblems(page);
    await enterWorld(page);
    await openIsland(page);
    await expect(page.locator('#portal-title')).toBeFocused();
    await expect(page.locator('#island-view canvas')).toBeVisible();

    const s = (await islandState(page))!;
    expect(s.missingTextures).toEqual([]);
    expect(s.notFound).toEqual([]);
    expect(s.glyphs).toBe(48);
    expect(s.flames).toBe(48);
    expect(s.particles).toBeGreaterThan(0);
    expect(s.lights).toBeLessThanOrEqual(10); // each point light costs on every pixel
    await page.screenshot({ path: 'test-results/screenshots/island.png' });

    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await islandState(page))!.cameraAzimuth).not.toBeCloseTo(s.cameraAzimuth, 2);
    // Walking keys move the camera here, not the player.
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

  test('going back before it finished loading leaves nothing behind', async ({ page }) => {
    await enterWorld(page);
    await page.getByRole('button', { name: 'Enter portal' }).click();
    await page.getByRole('button', { name: 'Back through the portal' }).click({ timeout: 5_000 });
    await expect(page.locator('#hud')).toBeVisible();
    await page.waitForTimeout(8_000); // let a late load finish
    expect(await islandState(page)).toBeNull();
    await expect(page.locator('#island-view canvas')).toHaveCount(0);
  });

  test('reduced motion: no particles, no camera easing', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enterWorld(page);
    await openIsland(page);
    const s = (await islandState(page))!;
    expect(s.particles).toBe(0);
    expect(s.damping).toBe(false);
  });

  test('phone layout: no sideways scroll, big enough buttons', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'phone only');
    await enterWorld(page);
    await openIsland(page);
    expect(await hasHorizontalOverflow(page)).toBe(false);
    expect(await smallTouchTargets(page, '#portal-screen')).toEqual([]);
    await page.screenshot({ path: 'test-results/screenshots/island-mobile.png' });
  });
});
