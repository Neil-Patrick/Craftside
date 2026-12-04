import { test, expect, type Page } from '@playwright/test';
import { enterRoom, state, trackProblems } from './helpers';

/** Walks right until the door is out of reach (arming it), then back until it is near. */
async function walkBackToDoor(page: Page) {
  await page.keyboard.down('d');
  await page.waitForTimeout(600);
  await page.keyboard.up('d');
  await page.keyboard.down('a');
  await expect.poll(async () => (await state(page)).doorNear, { timeout: 8_000, intervals: [100] }).toBe(true);
  await page.keyboard.up('a');
}

async function expectBackAtSelect(page: Page) {
  await expect(page.locator('#select-screen')).toBeVisible({ timeout: 5_000 });
  await expect(page.locator('#select-title')).toBeFocused();
  await expect(page.locator('#hud')).toBeHidden();
  await expect(page.locator('#game canvas')).toHaveCount(0);
  // The last choice is still selected, so entering again is one step.
  await expect(page.getByRole('radio', { name: 'Female builder', exact: true })).toBeChecked();
}

test.describe('door exit', () => {
  test('walk to the door, press E: back at character select, and the room starts fresh', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    const problems = trackProblems(page);
    await enterRoom(page);
    await walkBackToDoor(page);
    const prompt = page.locator('#interact-prompt');
    await expect(prompt.locator('.prompt-keys')).toHaveText('Press E to leave');
    await expect(page.getByRole('button', { name: 'Press E to leave' })).toBeVisible();
    await expect(page.locator('#announcer')).toContainText('Door nearby');
    await page.screenshot({ path: 'test-results/screenshots/door-near.png' });

    await page.keyboard.press('e');
    await expect.poll(async () => (await state(page))?.exiting ?? true).toBe(true);
    expect((await state(page))?.soundsPlayed ?? []).toContain('door-open');
    await expectBackAtSelect(page);

    await page.getByRole('button', { name: 'Enter the room' }).click();
    await expect(page.locator('#hud')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#game canvas')).toHaveCount(1);
    await expect.poll(async () => (await state(page))?.doorFrame).toBe(0);
    expect(problems).toEqual([]);
  });

  test('keyboard: the Leave room button works from anywhere and closes the guide', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterRoom(page);
    await page.getByRole('button', { name: 'Enchanting guide' }).click();
    await expect(page.locator('#guide-panel')).toHaveAttribute('data-state', 'open', { timeout: 5_000 });
    await page.getByRole('button', { name: 'Leave room' }).focus();
    await page.keyboard.press('Enter');
    await expectBackAtSelect(page);
    await expect(page.locator('#guide-panel')).toHaveAttribute('data-state', 'closed');
  });

  test('reduced motion: leaving is immediate, without fades', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await enterRoom(page);
    await page.getByRole('button', { name: 'Leave room' }).click();
    await expectBackAtSelect(page);
  });

  test('touch: tap the prompt at the door', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch device only');
    await enterRoom(page);
    const touch = { pointerType: 'touch', isPrimary: true };
    const right = page.getByRole('button', { name: 'Walk right' });
    const left = page.getByRole('button', { name: 'Walk left' });
    await right.dispatchEvent('pointerdown', { pointerId: 1, ...touch });
    await page.waitForTimeout(600);
    await right.dispatchEvent('pointerup', { pointerId: 1, ...touch });
    await left.dispatchEvent('pointerdown', { pointerId: 2, ...touch });
    await expect.poll(async () => (await state(page)).doorNear, { timeout: 8_000, intervals: [100] }).toBe(true);
    await left.dispatchEvent('pointerup', { pointerId: 2, ...touch });

    const prompt = page.locator('#interact-prompt');
    await expect(prompt.locator('.prompt-touch')).toHaveText('Tap to leave');
    await expect(page.getByRole('button', { name: 'Tap to leave' })).toBeVisible();
    await prompt.tap();
    await expectBackAtSelect(page);
  });
});
