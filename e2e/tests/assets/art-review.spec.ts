import path from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures.js';

/*
 * The fixture of the first quality gate. Also writes the pictures for the review to
 * tools/assets/output/art-review.
 */
const output = path.join(import.meta.dirname, '../../../tools/assets/output/art-review');
const VIEWPORT = { width: 1920 + 320, height: 1080 };

async function open(page: Page) {
  await page.goto('/art-review');
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 20_000,
  });
}
const choose = (page: Page, name: string, option: string) =>
  page.getByRole('combobox', { name }).selectOption(option);
/** Stops at a moment of the current clip, in percent. */
const stopAt = (page: Page, moment: number) =>
  page.getByRole('slider', { name: 'Moment, %' }).fill(String(moment));

async function picture(page: Page, name?: string) {
  // Camera transitions end within this time.
  await page.waitForTimeout(900);
  return page.locator('canvas').screenshot({
    ...(name && { path: path.join(output, `${name}.png`) }),
    style: 'button { display: none !important }',
  });
}

test('shows the candidates on the board and close up', async ({ page }) => {
  test.slow();
  await page.setViewportSize(VIEWPORT);
  await open(page);
  await stopAt(page, 0);
  await picture(page, 'board');
  await choose(page, 'Framing', 'amphora');
  await picture(page, 'amphora');
  await choose(page, 'Framing', 'soldier');
  await picture(page, 'soldier-idle');
});

test('plays every clip, and changes the equipment', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 900 + 320, height: 900 });
  await open(page);
  await page.getByRole('checkbox', { name: 'Selection indicator' }).uncheck();
  await choose(page, 'Framing', 'soldier');
  const seen: Buffer[] = [];
  const expectNew = (next: Buffer) => {
    expect(seen.some((each) => each.equals(next))).toBe(false);
    seen.push(next);
  };
  for (const [clip, moments] of [
    ['idle', [0]],
    ['walk', [0, 25, 50]],
    ['melee-attack', [34, 48, 53, 64]],
  ] as const) {
    await choose(page, 'Clip', clip);
    for (const moment of moments) {
      await stopAt(page, moment);
      expectNew(await picture(page, `${clip}-${moment}`));
    }
  }
  await choose(page, 'Clip', 'idle');
  await stopAt(page, 0);
  await choose(page, 'Primary hand', 'weapon-hoplite-spear');
  expectNew(await picture(page, 'idle-spear'));
  await page.getByRole('button', { name: 'Play the attack of this item' }).click();
  await expect(page.getByRole('combobox', { name: 'Clip' })).toHaveValue('melee-thrust');
  for (const moment of [30, 45, 55, 78]) {
    await stopAt(page, moment);
    expectNew(await picture(page, `melee-thrust-${moment}`));
  }
  // An attack follows the item in the hand.
  await choose(page, 'Primary hand', 'weapon-bronze-xiphos');
  await expect(page.getByRole('combobox', { name: 'Clip' })).toHaveValue('melee-attack');
  await choose(page, 'Clip', 'idle');
  await stopAt(page, 0);
  await page.getByRole('checkbox', { name: 'Shield' }).uncheck();
  await page.getByRole('checkbox', { name: 'Helmet' }).uncheck();
  await choose(page, 'Primary hand', 'none');
  expectNew(await picture(page, 'idle-without-equipment'));

  await page.getByRole('checkbox', { name: 'Play' }).check();
  const moving = await picture(page);
  expect((await picture(page)).equals(moving)).toBe(false);
});

test('can be reached, left and opened again', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Art review' }).click();
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 20_000,
  });
  await page.getByRole('link', { name: 'Asset Studio' }).click();
  await expect(page.getByRole('heading', { name: 'Asset Studio' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 20_000,
  });
  await expect(page.locator('canvas')).toHaveCount(1);
});
