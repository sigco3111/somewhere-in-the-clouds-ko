import { expect, test } from '@playwright/test';
import { waitReady, watchErrors } from './harness';

/** The production bundle (vite build + preview) boots cleanly and carries no dev harness. */
test('the production build boots without the dev harness', async ({ page }) => {
  const errors = watchErrors(page);
  const workers: string[] = [];
  page.on('worker', (worker) => workers.push(worker.url()));
  await page.goto('./');
  const state = await waitReady(page);
  expect(workers.some((url) => url.includes('texture-worker'))).toBe(true);
  const models = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((r) => r.name.includes('dock-ironwork'))
      .map((r) => r.name),
  );
  expect(models).toHaveLength(1);
  expect(models[0]).toContain('dock-ironwork.glb.bin');
  await expect(page.locator('#loss img')).toHaveJSProperty('complete', true);
  expect(
    await page.locator('#loss img').evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);
  expect(state.time).toBe(0);
  await expect(page.locator('#load-meter')).toHaveJSProperty('value', 100);
  await expect(page.locator('#start')).toBeVisible();
  await expect(page.locator('#quality')).toHaveValue('2');
  await page.waitForFunction(() => window.__game?.draws === 0);
  const follow = page.getByRole('link', { name: /원작자 @georgevibing 팔로우/ });
  const profile = 'https://x.com/georgevibing';
  await expect(follow).toHaveAttribute('href', profile);
  await page.context().route(profile, (route) => route.fulfill({ body: 'Profile' }));
  const opened = page.waitForEvent('popup');
  await follow.press('Enter');
  const tab = await opened;
  await expect(tab).toHaveURL(profile);
  await tab.close();
  await expect(page.locator('#start')).toBeVisible();
  await page.click('#settings');
  await expect(page.locator('#paused')).toHaveText('설정');
  await expect(follow).toBeVisible();
  await page.keyboard.press('Escape');
  await page.click('#start');
  await waitReady(page, { minTime: 0.25 });
  expect(await page.evaluate(() => window.__game?.draws)).toBeGreaterThan(0);
  await expect(page.locator('#loading')).toBeHidden();
  await expect(follow).toBeVisible();
  await expect(page).toHaveTitle('구름 어딘가');
  await expect(page.locator('#loading h1')).toContainText('구름 어딘가');
  const license = await page.request.get('./LICENSE.txt');
  expect(await license.text()).toContain('MIT License');
  const earcut = await page.request.get('./licenses/earcut-LICENSE.txt');
  expect(await earcut.text()).toContain('Copyright (c) 2024, Mapbox');
  console.log(`[smoke] prod backend=${state.backend} section=${state.section}`);
  expect(state.hasAdvanceTo).toBe(false);
  await page.keyboard.press('F9');
  await expect(page.locator('#dev-warp')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(follow).toBeVisible();
  await page.waitForFunction(() => window.__game?.draws === 0);
  await page.click('#restart');
  await expect(page.locator('#start')).toBeFocused();
  await expect(page.locator('#pause')).toBeHidden();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#scenic')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#loading')).toBeHidden();
  await page.waitForFunction(() => Number(window.__game?.speed) > 5);
  expect(errors).toEqual([]);
});

test('menus and photo return work with reduced motion and workers blocked', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Worker', { value: undefined });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./');
  await waitReady(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#reduced')).toBeChecked();
  await expect(page.locator('#resume')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#settings')).toBeFocused();
  await page.keyboard.press('w');
  await waitReady(page, { minTime: 0.3 });
  await page.keyboard.press('p');
  await expect(page.locator('#hud')).toBeHidden();
  await expect(page.locator('#creator a')).toBeVisible();
  await expect(page.locator('#hud')).toHaveCSS('transform', 'none');
  await page.keyboard.press('Escape');
  await expect(page.locator('#hud')).toBeVisible();
  expect(errors).toEqual([]);
});
