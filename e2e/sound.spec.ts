import { test, expect, type Page } from '@playwright/test';
import { enterWorld, state } from './helpers';

async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('#settings')).toBeVisible();
}

test.describe('sound', () => {
  test('the Sound switch in Settings mutes and unmutes, and the choice is remembered', async ({ page }) => {
    await enterWorld(page);
    await openSettings(page);
    const sound = page.getByRole('switch', { name: 'Sound' });
    await expect(sound).toBeChecked();
    expect((await state(page)).muted).toBe(false);

    await sound.uncheck();
    await expect(sound).not.toBeChecked();
    expect((await state(page)).muted).toBe(true);

    await enterWorld(page); // navigates again: a fresh visit
    await openSettings(page);
    await expect(sound).not.toBeChecked();
    expect((await state(page)).muted).toBe(true);

    await sound.check();
    expect((await state(page)).muted).toBe(false);
  });

  test('keyboard: Settings opens with Enter, the Sound switch is reached by Tab and toggled with Space', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await page.getByRole('button', { name: 'Settings' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#settings .panel-title')).toBeFocused();
    await page.keyboard.press('Tab'); // Close
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
    await page.keyboard.press('Tab');
    const sound = page.getByRole('switch', { name: 'Sound' });
    await expect(sound).toBeFocused();
    await page.keyboard.press('Space');
    await expect(sound).not.toBeChecked();
    expect((await state(page)).muted).toBe(true);
  });
});
