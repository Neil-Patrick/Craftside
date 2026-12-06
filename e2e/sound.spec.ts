import { test, expect } from '@playwright/test';
import { enterWorld, state } from './helpers';

test.describe('sound', () => {
  test('the Sound button mutes and unmutes, and the choice is remembered', async ({ page }) => {
    await enterWorld(page);
    const toggle = page.getByRole('button', { name: 'Sound', exact: true });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect((await state(page)).muted).toBe(false);
    const box = (await toggle.boundingBox())!;
    expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
    expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect((await state(page)).muted).toBe(true);

    await enterWorld(page); // navigates again: a fresh visit
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect((await state(page)).muted).toBe(true);

    await toggle.click();
    expect((await state(page)).muted).toBe(false);
  });

  test('keyboard: the Sound button follows the Lapis and Lore button in Tab order', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const toggle = page.getByRole('button', { name: 'Sound', exact: true });
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });
});
