import { test, expect } from '@playwright/test';
import { stubNetwork } from './helpers/questDriveStub.js';

/**
 * The satellite page streams live data at runtime. This test stubs the two
 * network sources with a tiny fixture so it stays fast and hermetic while
 * still exercising the real load pipeline, the merged-geometry budget and the
 * quality switch.
 */

test.describe.configure({ timeout: 180_000 });

test('satellite drive loads, merges and switches quality', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));

  await stubNetwork(page);
  await page.goto('/quest-drive.html?r=300');

  await page.waitForFunction(() => window.__questDrive?.getState().ready === true, null, { timeout: 120_000 });
  await page.waitForFunction(() => window.__questDrive.getState().counts !== null, null, { timeout: 120_000 });
  await expect(page.locator('#loading')).toBeHidden();

  const initial = await page.evaluate(() => window.__questDrive.getState());
  expect(initial.quality).toBe('high');
  expect(initial.counts.roads).toBeGreaterThan(0);
  expect(initial.counts.buildings).toBeGreaterThan(0);
  expect(initial.calls).toBeLessThan(120);

  const toPerformance = await page.evaluate(async () => {
    await window.__questDrive.setQuality('performance');
    return window.__questDrive.getState();
  });
  expect(toPerformance.quality).toBe('performance');
  expect(toPerformance.calls).toBeLessThan(120);

  const backToHigh = await page.evaluate(async () => {
    await window.__questDrive.setQuality('high');
    return window.__questDrive.getState();
  });
  expect(backToHigh.quality).toBe('high');
  expect(backToHigh.calls).toBeLessThan(120);

  // A standard wheel/pedal mapping: left-stick X plus the right trigger.
  const gamepad = await page.evaluate(async () => {
    const button = (value) => ({ value, pressed: value > 0.5, touched: value > 0 });
    const buttons = Array.from({ length: 17 }, () => button(0));
    buttons[7] = button(1);
    const pad = { connected: true, axes: [0.4, 0, 0, 0], buttons };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
    await new Promise((resolve) => setTimeout(resolve, 900));
    const after = window.__questDrive.getState().car;
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true });
    return after;
  });
  expect(gamepad.speed).toBeGreaterThan(0.5);

  expect(errors, 'no uncaught page errors').toHaveLength(0);
});

test('satellite drive and the map link to each other', async ({ page }) => {
  await page.goto('/');
  const forward = page.locator('a.brand-link');
  await expect(forward).toBeVisible();
  await expect(forward).toHaveAttribute('href', /^\.\/quest-drive\.html(\?|$)/);

  await page.goto('/quest-drive.html');
  const back = page.locator('a.back');
  await expect(back).toBeVisible();
  await expect(back).toHaveAttribute('href', './?mode=map');
  await expect(back).toContainText('Road sand table');
});

test('satellite drive offers the Heartland map dropdown', async ({ page }) => {
  await page.goto('/quest-drive.html');
  const picker = page.locator('#place-select');
  await expect(picker).toBeVisible();
  await expect(picker).toHaveValue('default');
  await expect(picker.locator('option')).toHaveCount(4);
  await expect(picker.locator('option[value="tuma"]')).toContainText('274 Tuma Road');
  await expect(picker.locator('option[value="heartland"]')).toContainText('Heartland');
});
