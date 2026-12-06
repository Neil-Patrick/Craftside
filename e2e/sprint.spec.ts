import { expect, test, type Page } from '@playwright/test';
import { enterWorld, islandState, openIsland, state } from './helpers';

const sprinting = async (page: Page) => (await state(page)).sprinting;
const islandSprinting = async (page: Page) => (await islandState(page))?.sprinting;

/** Distance walked while holding `key` (plus Shift when sprinting) for a second. */
async function walk(page: Page, key: string, sprint: boolean): Promise<number> {
  const before = (await state(page)).playerX!;
  if (sprint) await page.keyboard.down('Shift');
  await page.keyboard.down(key);
  await page.waitForTimeout(1000);
  if (sprint) expect(await sprinting(page)).toBe(true);
  await page.keyboard.up(key);
  if (sprint) await page.keyboard.up('Shift');
  return Math.abs((await state(page)).playerX! - before);
}

test.describe('sprint', () => {
  test('2D: Shift makes the player clearly faster', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page);
    const walked = await walk(page, 'd', false);
    expect(await sprinting(page)).toBe(false);
    await walk(page, 'a', false); // back toward the start (clamped at the left edge)
    const sprinted = await walk(page, 'd', true);
    expect(walked).toBeGreaterThan(10);
    expect(sprinted / walked).toBeGreaterThan(1.2);
    await expect.poll(() => sprinting(page)).toBe(false);
  });

  test('island: sprinting while Shift and W are held', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    test.setTimeout(120_000);
    await enterWorld(page);
    await openIsland(page);
    await page.keyboard.down('w');
    expect(await islandSprinting(page)).toBe(false);
    await page.keyboard.down('Shift');
    await expect.poll(() => islandSprinting(page), { timeout: 15_000 }).toBe(true);
    await page.keyboard.up('Shift');
    await page.keyboard.up('w');
    await expect.poll(() => islandSprinting(page), { timeout: 15_000 }).toBe(false);
  });

  test('touch: the Sprint button toggles', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'touch screens only');
    await enterWorld(page);
    const sprint = page.locator('#hud [data-sprint]');
    await expect(sprint).toHaveAttribute('aria-pressed', 'false');
    await sprint.tap();
    await expect(sprint).toHaveAttribute('aria-pressed', 'true');
    await sprint.tap();
    await expect(sprint).toHaveAttribute('aria-pressed', 'false');
  });
});
