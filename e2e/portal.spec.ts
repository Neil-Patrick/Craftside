import { test, expect, type Page } from '@playwright/test';
import { enterWorld, portalSign, smallTouchTargets, state, trackProblems } from './helpers';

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

  test('keyboard only: the Lapis and Lore sign works from the start, Main Menu goes to the title screen', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await page.keyboard.press('Tab');
    await expect(page.locator('#portal-sign')).toBeFocused(); // the first stop in the world
    await expect(portalSign(page)).toBeFocused();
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
    expect(s.portalBook).toMatchObject({ shown: true, moving: false }); // the book holds still
    await expect(portalSign(page).locator('.title-sparkles')).toBeHidden();
    await portalSign(page).click();
    await expectBehindPortal(page);
  });

  test('the enchanted book floats over the portal under the Lapis and Lore sign; Enter on the sign goes through', async ({ page }, testInfo) => {
    const problems = trackProblems(page);
    await enterWorld(page);
    let s = await state(page);
    expect(s.missingTextures).toEqual([]);
    expect(s.portalBook).toMatchObject({ shown: true, moving: true });
    const sign = portalSign(page);
    await expect(sign).toBeVisible();
    await expect(sign.locator('.title-letter')).toHaveCount('LapisandLore'.length);
    expect(await smallTouchTargets(page, '#hud')).toEqual([]);
    const box = (await sign.boundingBox())!;
    const viewport = page.viewportSize()!;
    // Inside the view, also on phones where the portal starts just past the right edge.
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    // It stands on the point above the book (or waits at the edge, when that point is out of view).
    expect(s.portalAnchor.visible).toBe(true);
    if (s.portalAnchor.onScreen && s.portalAnchor.x - box.width / 2 > 8 && s.portalAnchor.x + box.width / 2 < viewport.width - 8) {
      expect(Math.abs(box.x + box.width / 2 - s.portalAnchor.x)).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(box.y + box.height - s.portalAnchor.y)).toBeLessThanOrEqual(1);
    const bookTop = (s.portalBook!.y - 14 - s.cameraScrollY) * s.zoom; // the book is 14 px tall
    expect(box.y + box.height).toBeLessThanOrEqual(bookTop + 1);
    await page.screenshot({ path: `test-results/screenshots/portal-sign-${testInfo.project.name}.png` });

    if (testInfo.project.name !== 'mobile') {
      // It follows the portal as the camera moves with the player.
      const before = s.portalAnchor.x;
      await page.keyboard.down('d');
      await expect.poll(async () => (await state(page)).scrollX, { timeout: 10_000 }).toBeGreaterThan(40);
      await page.keyboard.up('d');
      s = await state(page);
      expect(s.portalAnchor.x).toBeLessThan(before - 40 * s.zoom + 2);
      await expect.poll(async () => Math.round((await sign.boundingBox())!.x + (await sign.boundingBox())!.width / 2)).toBeLessThan(
        Math.round(box.x + box.width / 2) - 100,
      );
    }

    await sign.focus();
    await page.keyboard.press('Enter');
    await expectBehindPortal(page);
    expect(problems).toEqual([]);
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
