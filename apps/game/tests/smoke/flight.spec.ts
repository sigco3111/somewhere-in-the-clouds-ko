import { expect, test } from '@playwright/test';
import { waitReady, watchErrors } from './harness';

test('manual takeoff, bank and boost, pause, resize and resume', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    const key = 'somewhere-in-the-clouds:settings';
    // The init script also runs on reload. Preserve the player's changes.
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, JSON.stringify({ v: 1, data: { reduced: true } }));
    }
  });
  // Advance several 60 Hz simulation ticks per rendered frame on the CPU runner.
  const software = test.info().project.metadata.softwareRendering;
  await page.goto(`./?fixed-fps=${software ? 4 : 60}`);
  const initial = await waitReady(page);
  await page.keyboard.down('w');
  await page.waitForFunction(() => Number(window.__game?.speed) > 10);
  await page.keyboard.up('w');
  await page.keyboard.down('a');
  await page.keyboard.down('Space');
  await page.waitForFunction(
    () => Number(window.__game?.heading) < 0 && Number(window.__game?.speed) > 30,
  );
  await page.keyboard.up('a');
  await page.keyboard.up('Space');
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).toBeVisible();
  await expect(page.locator('#reduced')).toBeChecked();
  await expect(page.locator('#credits')).toContainText('구름 어딘가');
  const paused = await waitReady(page);
  expect(paused.z).toBeLessThan(initial.z ?? 0);
  await page.setViewportSize(software ? { width: 640, height: 400 } : { width: 1152, height: 768 });
  await page.selectOption('#quality', '1');
  await page.uncheck('#reduced');
  expect(
    await page.evaluate(() => localStorage.getItem('somewhere-in-the-clouds:settings')),
  ).toBeTruthy();
  expect((await waitReady(page)).time).toBe(paused.time);
  await page.click('#resume');
  await waitReady(page, { minTime: paused.time + 0.1 });
  await page.keyboard.press('h');
  await expect(page.locator('#hud')).toBeHidden();
  await page.keyboard.press('h');
  await expect(page.locator('#hud')).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.locator('#hud')).toBeHidden();
  const download = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const photo = await download;
  expect(photo.suggestedFilename()).toBe('somewhere-in-the-clouds.png');
  const stream = await photo.createReadStream();
  let size = 0;
  for await (const chunk of stream) size += chunk.length;
  expect(size).toBeGreaterThan(50000);
  await page.keyboard.press('p');
  await expect(page.locator('#hud')).toBeVisible();
  await page.reload();
  await waitReady(page);
  await expect(page.locator('#quality')).toHaveValue('1');
  await expect(page.locator('#reduced')).not.toBeChecked();
  expect(errors).toEqual([]);
});

test('a missed approach has consequences and the pilot can repair', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?warp=act1.approach&capture=1');
  await waitReady(page);
  await page.keyboard.down('w');
  await page.evaluate(() => window.__game?.advanceTo?.(13));
  await page.keyboard.up('w');
  const hit = await waitReady(page);
  expect(hit.health).toBeLessThan(1);
  expect(hit.health).toBeGreaterThan(0);
  await page.keyboard.press('1');
  await page.evaluate(() => window.__game?.advanceTo?.(13.1));
  expect((await waitReady(page)).health).toBeGreaterThan(hit.health ?? 1);
  expect(errors).toEqual([]);
});

test('the scenic flight crosses cloud and arrives undamaged', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?capture=1&tour=1&autopilot=1');
  await waitReady(page);
  await page.evaluate(() => window.__game?.advanceTo?.(22));
  const cloud = await waitReady(page);
  expect(cloud.cloud).toBeGreaterThan(0.1);
  await page.evaluate(() => window.__game?.advanceTo?.(350));
  const arrival = await waitReady(page);
  expect(arrival.beat).toBe('DOCKED');
  expect(arrival.health).toBe(1);
  expect(arrival.done).toBe(true);
  expect(errors).toEqual([]);
});

test('a fatal strike waits for a decision, then restores a safe flight', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?warp=act1.approach&capture=1');
  await waitReady(page);
  const advance = (t: number) => page.evaluate((time) => window.__game?.advanceTo?.(time), t);
  await page.keyboard.down('w');
  await advance(4);
  await page.keyboard.down('Space');
  await advance(9);
  await page.keyboard.up('Space');
  await page.keyboard.up('w');
  expect((await waitReady(page)).beat).toBe('CRASHED');
  await expect(page.locator('#loss')).toBeHidden();
  await advance(11);
  await expect(page.locator('#retry')).toBeFocused();
  await expect(page.locator('#creator a')).toBeVisible();
  expect((await waitReady(page)).health).toBe(0);
  await page.keyboard.press('Enter');
  await advance(11.25);
  expect((await waitReady(page)).health).toBe(1);
  await expect(page.locator('#loss')).toBeHidden();
  await page.keyboard.press('w');
  await advance(11.55);
  expect((await waitReady(page)).speed).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
