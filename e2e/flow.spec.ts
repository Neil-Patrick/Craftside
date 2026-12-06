import { test, expect, type Page } from '@playwright/test';
import { enterWorld, gotoTitle, openIsland, pickCharacter, state, trackProblems } from './helpers';

// Moving between places: after the island, Main Menu then Play must lead into the 2D world (not back to the
// island), and no purple portal fade may be left over the world. (A click on Play used to reach the 2D
// portal's click zone under it: the island opened by itself, and the next Main Menu left a purple screen.)

test.describe('flow between places', () => {
  test.setTimeout(240_000); // the island loads twice (software WebGL in tests)
  test.skip(({ isMobile }) => isMobile, 'covered on desktop');

  /** On the title screen with the world behind it, no fade over it, the portal waiting. */
  async function expectCleanTitle(page: Page): Promise<void> {
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#portal-screen')).toBeHidden();
    await expect.poll(async () => (await state(page)).cameraFaded).toBe(false);
    expect((await state(page)).portalState).toBe('idle');
  }

  /** Play from the title: lands in the 2D world and stays there. */
  async function playIntoWorld(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    expect((await state(page)).portalState).toBe('idle'); // the click did not reach the portal
    await page.getByRole('button', { name: 'Enter the World' }).click();
    await expect(page.locator('#hud')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500); // longer than the portal's fade: nothing opens by itself
    await expect(page.locator('#portal-screen')).toBeHidden();
    await expect(page.locator('#ui')).toHaveAttribute('data-place', 'world');
    const s = await state(page);
    expect(s.playerX).not.toBeNull();
    expect(s.portalState).toBe('idle');
    expect(s.cameraFaded).toBe(false);
  }

  test('world → island → Main Menu → Play → Main Menu again', async ({ page }) => {
    const problems = trackProblems(page);
    await enterWorld(page);
    await openIsland(page);
    await page.getByRole('button', { name: 'Main Menu' }).click();
    await expectCleanTitle(page);
    await playIntoWorld(page);
    await page.getByRole('button', { name: 'Main Menu' }).click();
    await expectCleanTitle(page);
    await page.screenshot({ path: 'test-results/screenshots/flow-title-after-island.png' });
    expect(problems).toEqual([]);
  });

  test('title → Play → portal sign → Main Menu → Play → Main Menu again', async ({ page }) => {
    await gotoTitle(page);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await pickCharacter(page, 'Male Builder');
    await page.getByRole('button', { name: 'Enter the World' }).click();
    await expect(page.locator('#hud')).toBeVisible({ timeout: 20_000 });
    await openIsland(page);
    await page.getByRole('button', { name: 'Main Menu' }).click();
    await expectCleanTitle(page);
    await playIntoWorld(page);
    await page.getByRole('button', { name: 'Main Menu' }).click();
    await expectCleanTitle(page);
  });
});
