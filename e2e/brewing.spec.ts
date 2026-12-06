import { test, expect, type Page } from '@playwright/test';
import { enterWorld, hasHorizontalOverflow, state, trackProblems } from './helpers';

const sign = (page: Page) => page.locator('#brewing-sign');

/** Holds Walk Right (keyboard or touch) until the player is next to the Brewing Guide portal. */
async function walkToBrewing(page: Page, touch: boolean) {
  const right = page.getByRole('button', { name: 'Walk Right' });
  if (touch) await right.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', isPrimary: true });
  else await page.keyboard.down('d');
  await expect.poll(async () => (await state(page)).brewing?.near, { timeout: 20_000, intervals: [100] }).toBe(true);
  if (touch) await right.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'touch', isPrimary: true });
  else await page.keyboard.up('d');
}

async function expectStillOutside(page: Page) {
  await expect(page.locator('#portal-screen')).toBeHidden();
  await expect(page.locator('#ui')).toHaveAttribute('data-place', 'world');
  expect((await state(page)).portalState).toBe('idle');
}

test.describe('Brewing Guide portal (coming soon)', () => {
  test.setTimeout(90_000); // walking across the world under software WebGL
  test('stands to the right of the Nether portal, before the end fade', async ({ page }) => {
    const problems = trackProblems(page);
    await enterWorld(page);
    const s = await state(page);
    expect(s.missingTextures).toEqual([]);
    expect(s.brewing).not.toBeNull();
    expect(s.brewing!.x).toBeGreaterThan(s.portalX + 48); // clear of the first archway
    expect(s.brewing!.x + 32).toBeLessThan(s.fadeStartX!); // the archway ends before the fade
    expect(problems).toEqual([]);
  });

  test('walk there: the prompt says Coming Soon, E does not open the island', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    const problems = trackProblems(page);
    await enterWorld(page);
    await walkToBrewing(page, false);

    const prompt = page.locator('#interact-prompt');
    await expect(prompt.locator('.prompt-keys')).toHaveText('Brewing Guide: Coming Soon');
    await expect(page.getByRole('button', { name: 'Brewing Guide: Coming Soon' })).toBeVisible();
    await expect(page.locator('#announcer')).toContainText('Brewing Guide portal nearby');

    await page.keyboard.press('e');
    await expect.poll(async () => (await state(page)).soundsPlayed).toContain('not-yet');
    await page.waitForTimeout(800); // a real way in would have shown the island by now
    await expectStillOutside(page);
    await expect(prompt).toBeVisible();
    await expect(page.locator('#hud')).toBeVisible();

    // Clicking the prompt or the portal does not open it either, and the sign shakes once.
    await prompt.click();
    await expect(sign(page)).toHaveClass(/is-shaking/);
    await expect(sign(page)).not.toHaveClass(/is-shaking/);
    await expectStillOutside(page);
    expect(problems).toEqual([]);
  });

  test('its sign is visible near it and follows the camera', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await walkToBrewing(page, false);
    await expect(sign(page)).toBeVisible();
    await expect(sign(page).locator('.title-letter')).toHaveCount('ComingSoon'.length);
    await expect(sign(page)).toHaveAttribute('aria-hidden', 'true');
    // The camera is still settling after the walk: wait until the sign stands on the point the game sent.
    await expect
      .poll(async () => {
        const anchor = (await state(page)).brewing!.anchor!;
        const b = (await sign(page).boundingBox())!;
        return Math.max(Math.abs(b.x + b.width / 2 - anchor.x), Math.abs(b.y + b.height - anchor.y));
      })
      .toBeLessThanOrEqual(2);
    const s = await state(page);
    const box = (await sign(page).boundingBox())!;
    // It is not a button and takes no clicks.
    expect(await sign(page).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
    await page.screenshot({ path: 'test-results/screenshots/brewing-portal-desktop.png' });

    // Walking back the way they came moves the camera, and the sign with it.
    const before = s.brewing!.anchor!.x;
    await page.keyboard.down('a');
    await expect.poll(async () => (await state(page)).brewing!.anchor!.x, { timeout: 10_000 }).toBeGreaterThan(before + 30);
    await page.keyboard.up('a');
    await expect.poll(async () => Math.round((await sign(page).boundingBox())?.x ?? -1)).toBeGreaterThan(Math.round(box.x) + 20);
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });

  test('its sign hides while the portal is off screen', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await page.setViewportSize({ width: 360, height: 640 });
    await enterWorld(page); // the player at the spawn: the far portal is out of view on a phone-sized screen
    const s = await state(page);
    expect(s.brewing!.anchor!.onScreen).toBe(false);
    await expect(sign(page)).toBeHidden();
    await expect(page.locator('#portal-sign')).toBeVisible(); // the Lapis and Lore sign waits at the edge instead
  });

  test('touch: tap the prompt, nothing opens', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await enterWorld(page);
    await walkToBrewing(page, true);
    const prompt = page.locator('#interact-prompt');
    await expect(prompt.locator('.prompt-touch')).toHaveText('Brewing Guide: Coming Soon');
    await expect(sign(page)).toBeVisible();
    await page.screenshot({ path: 'test-results/screenshots/brewing-portal-mobile.png' });
    await prompt.tap();
    await expect.poll(async () => (await state(page)).soundsPlayed).toContain('not-yet');
    await page.waitForTimeout(800);
    await expectStillOutside(page);
  });

  test('reduced motion: the sign does not shake', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enterWorld(page);
    await walkToBrewing(page, false);
    await page.keyboard.press('e');
    await expect.poll(async () => (await state(page)).soundsPlayed).toContain('not-yet');
    await page.waitForTimeout(300);
    await expect(sign(page)).not.toHaveClass(/is-shaking/);
    await expectStillOutside(page);
  });
});
