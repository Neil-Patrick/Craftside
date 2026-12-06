import { test, expect, type Page } from '@playwright/test';
import { enterWorld, state, trackProblems } from './helpers';

/** Holds a key until the player is next to the portal. */
async function walkToPortal(page: Page) {
  await page.keyboard.down('d');
  await expect.poll(async () => (await state(page)).portalNear, { timeout: 15_000, intervals: [100] }).toBe(true);
  await page.keyboard.up('d');
}

async function expectBehindPortal(page: Page) {
  await expect(page.locator('#portal-screen')).toBeVisible({ timeout: 5_000 });
  await expect(page.locator('#portal-title')).toBeFocused();
  await expect(page.locator('#hud')).toBeHidden();
  expect((await state(page)).portalState).toBe('away');
}

async function expectBackOutside(page: Page) {
  await expect(page.locator('#portal-screen')).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#hud-title')).toBeFocused();
  const s = await state(page);
  expect(s.portalState).toBe('idle');
  expect(s.playerX).toBe(s.portalX); // standing in the portal
  // "Press E to Enter" waits until the player has stepped out of the portal.
  expect(s.portalNear).toBe(false);
  await expect(page.locator('#interact-prompt')).toBeHidden();
}

test.describe('portal', () => {
  test.setTimeout(90_000); // entering loads the 3D island (software WebGL in tests)

  test('walk to the portal, press E, come back with Escape', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    const problems = trackProblems(page);
    await enterWorld(page);
    let s = await state(page);
    expect(s.portalAnimating).toBe(true);
    expect(s.portalSparks).toBe(true);

    await walkToPortal(page);
    const prompt = page.locator('#interact-prompt');
    await expect(prompt.locator('.prompt-keys')).toHaveText('Press E to Enter');
    await expect(page.getByRole('button', { name: 'Press E to Enter' })).toBeVisible(); // visible text = name
    await expect(page.locator('#announcer')).toContainText('Nether portal nearby');
    expect((await state(page)).soundsPlayed).toContain('portal-ambient');
    await page.screenshot({ path: 'test-results/screenshots/portal-near.png' });

    await page.keyboard.press('e');
    await expect(prompt).toBeHidden();
    await expectBehindPortal(page);
    expect((await state(page)).soundsPlayed).toContain('portal-trigger');
    await page.screenshot({ path: 'test-results/screenshots/portal-behind.png' });

    // Walking keys do nothing behind the portal.
    const x = (await state(page)).playerX;
    await page.keyboard.down('a');
    await page.waitForTimeout(300);
    await page.keyboard.up('a');
    expect((await state(page)).playerX).toBe(x);

    await page.keyboard.press('Escape');
    await expectBackOutside(page);
    s = await state(page);
    expect(s.soundsPlayed.at(-1)).toBe('portal-travel');
    expect(problems).toEqual([]);
  });

  test('clicking the portal enters it from anywhere', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'mouse');
    await enterWorld(page);
    await walkToPortal(page);
    // The portal sits under the prompt; click its middle on the canvas.
    const box = (await page.locator('#interact-prompt').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height + 80);
    await expectBehindPortal(page);
    await page.keyboard.press('Escape'); // Esc goes back to the 2D world
    await expectBackOutside(page);
  });

  test('keyboard only: the Lapis and Lore button works from the start, Main Menu goes to the title screen', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Lapis and Lore' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expectBehindPortal(page);
    // The portal title has focus; the icon bar follows: Main Menu (to the title screen) comes first.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Main Menu' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#title-screen')).toBeVisible();
    await expect(page.locator('#portal-screen')).toBeHidden();
  });

  test('reduced motion: still portal, no particles, no fade', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enterWorld(page);
    const s = await state(page);
    expect(s.portalAnimating).toBe(false);
    expect(s.portalFrame).toBe(0);
    expect(s.portalSparks).toBe(false);
    expect(s.layers.every((l) => l.scroll === 1 && l.offset === 0)).toBe(true);
    await page.getByRole('button', { name: 'Lapis and Lore' }).click();
    await expectBehindPortal(page);
  });

  test('touch: walk to the portal and tap the prompt', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await enterWorld(page);
    const right = page.getByRole('button', { name: 'Walk Right' });
    await right.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    await expect.poll(async () => (await state(page)).portalNear, { timeout: 15_000, intervals: [100] }).toBe(true);
    await right.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true });
    const prompt = page.locator('#interact-prompt');
    await expect(prompt.locator('.prompt-touch')).toHaveText('Tap to Enter');
    const box = (await prompt.boundingBox())!;
    expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
    expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: 'test-results/screenshots/portal-near-mobile.png' });
    await prompt.tap();
    await expectBehindPortal(page);
    await page.screenshot({ path: 'test-results/screenshots/portal-behind-mobile.png' });
  });
});
