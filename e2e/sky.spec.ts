import { test, expect, type Page } from '@playwright/test';
import { enterWorld, gotoTitle, pickCharacter, state, trackProblems, waitForTitle } from './helpers';

// The 2D sky follows the clock (Philippine time; ?time=HH:MM overrides it), like the island, and the world
// ends in black. The title screen runs the same world without a player, so most checks run there.

const WORLD_WIDTH_PX = 400; // 25 tiles x 16px, see src/data/world.json

/** The title screen at this time of day, once the world (and its sky) has started. */
async function skyAt(page: Page, time: string) {
  await gotoTitle(page, `time=${time}`);
  await expect.poll(async () => (await state(page)).sky, { timeout: 20_000 }).not.toBeNull();
  const s = await state(page);
  return { ...s, sky: s.sky! };
}

test.describe('sky', () => {
  test('the time of day sets the phase, the sun, the moon and the stars', async ({ page }) => {
    const problems = trackProblems(page);
    const expected = [
      { time: '06:00', phase: 'dawn' },
      { time: '12:00', phase: 'day' },
      { time: '18:00', phase: 'dusk' },
      { time: '00:00', phase: 'night' },
    ] as const;
    for (const { time, phase } of expected) {
      const s = await skyAt(page, time);
      expect(s.missingTextures, time).toEqual([]);
      expect(s.sky.phase, time).toBe(phase);
      expect(s.sky.minutes, time).toBe(Number(time.slice(0, 2)) * 60 + Number(time.slice(3)));
      if (phase === 'day') {
        expect(s.sky.sun.visible).toBe(true);
        expect(s.sky.moon.visible).toBe(false);
        expect(s.sky.stars).toBe(0);
        expect(s.sky.lanterns).toBe(0);
        expect(s.sky.sun.y, 'high at noon').toBeLessThan(60);
      }
      if (phase === 'night') {
        expect(s.sky.moon.visible).toBe(true);
        expect(s.sky.sun.visible).toBe(false);
        expect(s.sky.stars).toBe(1);
        expect(s.sky.lanterns).toBe(1);
      }
    }
    expect(problems).toEqual([]);
  });

  test('the sun crosses the view during the day', async ({ page }) => {
    const morning = (await skyAt(page, '09:00')).sky.sun;
    const afternoon = (await skyAt(page, '15:00')).sky.sun;
    expect(morning.visible && afternoon.visible).toBe(true);
    expect(afternoon.x).toBeGreaterThan(morning.x);
  });

  test('the sky is a different color at noon and at midnight', async ({ page }) => {
    const noon = (await skyAt(page, '12:00')).sky.top;
    const midnight = (await skyAt(page, '00:00')).sky.top;
    expect(noon).toMatch(/^#[0-9a-f]{6}$/);
    expect(midnight).toMatch(/^#[0-9a-f]{6}$/);
    expect(noon).not.toBe(midnight);
  });

  test('the 2D world shows the clock in PHT, on one row with the icons', async ({ page }) => {
    await enterWorld(page, 'Female Builder', 'time=18:30');
    const clock = page.locator('.world-clock');
    await expect(clock).toBeVisible();
    await expect(clock).toContainText('6:30 PM');
    await expect(clock).toContainText('PHT');
    // The icon bar never wraps below the clock (an open panel sits under the first row).
    const time = await clock.boundingBox();
    const help = await page.locator('#hud').getByRole('button', { name: 'How to Play' }).boundingBox();
    expect(Math.abs(help!.y - time!.y)).toBeLessThan(2);
    expect(time!.x + time!.width).toBeLessThan(help!.x);
    await page.screenshot({ path: 'test-results/screenshots/world-clock.png' });
  });

  test('the player stops partway into the black at the end of the world', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard');
    await enterWorld(page, 'Female Builder', 'time=00:00');
    const { fadeStartX, walkLimitX } = await state(page);
    expect(fadeStartX).toBeGreaterThan(0);
    expect(walkLimitX).toBeGreaterThan(fadeStartX!);
    expect(walkLimitX).toBeLessThan(WORLD_WIDTH_PX);
    await page.keyboard.down('d');
    await expect.poll(async () => (await state(page)).playerX, { timeout: 15_000 }).toBe(walkLimitX);
    await page.waitForTimeout(400); // keeps pushing: stays put
    await page.keyboard.up('d');
    expect((await state(page)).playerX).toBe(walkLimitX);
    await page.screenshot({ path: 'test-results/screenshots/sky-end-of-world.png' });
  });
});

// Behind the title screen the camera sits in the sky above the world; after choosing a character it glides
// down to them (about 2.5 s; a cut under reduced motion), and the HUD shows only then.
test.describe('title sky and the glide down', () => {
  test.skip(({ isMobile }) => isMobile, 'widths are set explicitly on desktop');

  test('the title screen shows only sky, at desktop and phone widths', async ({ page }) => {
    const problems = trackProblems(page);
    for (const [width, height] of [
      [1280, 720],
      [375, 812],
    ]) {
      await page.setViewportSize({ width, height });
      await gotoTitle(page, 'time=00:00');
      await expect.poll(async () => (await state(page)).sky, { timeout: 20_000 }).not.toBeNull();
      await page.waitForTimeout(300); // a few frames, and the layout after the resize
      const s = await state(page);
      expect(s.playerX).toBeNull();
      expect(s.cameraScrollY, `sky view at ${width}px`).toBe(s.skyTop);
      // The whole view is above the world: no ground, no hills.
      expect(s.cameraScrollY + s.gameSize.height).toBeLessThanOrEqual(s.worldTop);
      expect(s.cameraScrollY + s.gameSize.height).toBeLessThanOrEqual(0);
      expect(s.sky!.stars).toBe(1);
      await page.screenshot({ path: `test-results/screenshots/title-sky-${width}.png` });
    }
    // By day the sun shows in the sky view.
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoTitle(page, 'time=12:00');
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/screenshots/title-sky-1280-noon.png' });
    expect(problems).toEqual([]);
  });

  test('Enter the World glides down to the player, then shows the HUD', async ({ page }) => {
    await gotoTitle(page);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await pickCharacter(page, 'Female Builder');
    await page.getByRole('button', { name: 'Enter the World' }).click();
    await expect.poll(async () => (await state(page)).gliding, { timeout: 10_000, intervals: [50] }).toBe(true);
    await expect(page.locator('#hud')).toBeHidden();
    let s = await state(page);
    expect(s.playerX).not.toBeNull();
    expect(s.portalAnchor.visible).toBe(false);
    await page.waitForTimeout(900);
    s = await state(page);
    if (s.gliding) {
      expect(s.cameraScrollY).toBeGreaterThan(s.skyTop);
      expect(s.cameraScrollY).toBeLessThan(s.worldTop);
      await page.screenshot({ path: 'test-results/screenshots/title-glide-mid.png' });
    }
    await expect(page.locator('#hud')).toBeVisible({ timeout: 20_000 });
    s = await state(page);
    expect(s.gliding).toBe(false);
    expect(s.cameraScrollY).toBe(s.worldTop);
    expect(s.playerX!).toBeGreaterThan(s.scrollX);
    expect(s.playerX!).toBeLessThan(s.scrollX + s.gameSize.width);
    expect(s.portalNear).toBe(false);
    expect(s.soundsPlayed).not.toContain('portal-ambient');
    await expect(page.locator('#hud-title')).toBeFocused();
    await expect(page.locator('#portal-sign')).toBeVisible();
  });

  test('reduced motion: no glide, straight to the player', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await gotoTitle(page);
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await pickCharacter(page, 'Female Builder');
    await page.getByRole('button', { name: 'Enter the World' }).click();
    await expect(page.locator('#hud')).toBeVisible({ timeout: 2_000 }); // well before a glide would end
    const s = await state(page);
    expect(s.gliding).toBe(false);
    expect(s.cameraScrollY).toBe(s.worldTop);
  });

  test('Main Menu puts the camera back in the sky at once', async ({ page }) => {
    await enterWorld(page);
    await page.getByRole('button', { name: 'Main Menu' }).click();
    await waitForTitle(page);
    const s = await state(page);
    expect(s.playerX).toBeNull();
    expect(s.cameraScrollY).toBe(s.skyTop);
    expect(s.cameraFaded).toBe(false);
  });
});
