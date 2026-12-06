import { test, expect, type Page } from '@playwright/test';
import { gotoTitle } from './helpers';

const clicks = (page: Page) => page.evaluate(() => (window as unknown as { __craftsideUiSound: { played: { click: number } } }).__craftsideUiSound.played.click);

test.describe('ui sounds', () => {
  test('buttons click, and muting stops the clicks', async ({ page }) => {
    await gotoTitle(page);
    const start = await clicks(page);

    await page.getByRole('button', { name: 'Settings' }).first().click();
    await expect(page.locator('#settings')).toBeVisible();
    expect(await clicks(page)).toBeGreaterThan(start);

    const sound = page.getByRole('switch', { name: 'Sound' });
    await sound.uncheck(); // the switch's own click still plays (sound is on until it changes)
    await expect(sound).not.toBeChecked();
    const muted = await clicks(page);

    await page.getByRole('switch', { name: 'Reduce Motion' }).check();
    await page.getByRole('switch', { name: 'Reduce Motion' }).uncheck();
    expect(await clicks(page)).toBe(muted);
  });
});
