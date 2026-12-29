import path from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures.js';

/*
 * GR-06 in the real renderer, next to the soldier. Also writes the pictures for the review to
 * tools/assets/output/creature-review.
 */
const output = path.join(import.meta.dirname, '../../../tools/assets/output/creature-review');

async function open(page: Page) {
  await page.goto('/creature-review');
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 20_000,
  });
}
const choose = (page: Page, name: string, option: string) =>
  page.getByRole('combobox', { name }).selectOption(option);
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

test('shows the Minotaur next to soldiers, from the board camera', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1600 + 320, height: 900 });
  await open(page);
  await stopAt(page, 0);
  await picture(page, 'side-by-side');
  for (const degrees of [60, 180, 300]) {
    await choose(page, 'Facing', `${degrees}°`);
    await picture(page, `facing-${degrees}`);
  }
  await choose(page, 'Facing', '0°');
  await choose(page, 'Framing', 'board');
  await picture(page, 'board');
  await choose(page, 'Framing', 'creature');
  await picture(page, 'creature');
  await choose(page, 'Framing', 'head');
  await picture(page, 'head');
  await choose(page, 'Framing', 'combat');
  await choose(page, 'Soldiers', 'face to face');
  await picture(page, 'face-to-face');
  await choose(page, 'Soldiers', 'surrounded');
  await picture(page, 'surrounded');
});

test('plays every clip, with and without the axe', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 800 + 320, height: 800 });
  await open(page);
  await choose(page, 'Framing', 'creature');
  const seen: Buffer[] = [];
  const expectNew = (next: Buffer) => {
    expect(seen.some((each) => each.equals(next))).toBe(false);
    seen.push(next);
  };
  for (const [clip, moments] of [
    ['idle', [0]],
    ['walk', [0, 25]],
    ['melee-attack', [35, 50, 57, 65]],
    ['receive-hit', [35]],
    ['charge-ready', [32, 45]],
  ] as const) {
    await choose(page, 'Clip', clip);
    for (const moment of moments) {
      await stopAt(page, moment);
      expectNew(await picture(page, `${clip}-${moment}`));
    }
  }
  await page.getByRole('checkbox', { name: 'Axe' }).uncheck();
  expectNew(await picture(page));
  await page.getByRole('checkbox', { name: 'Play' }).check();
  const moving = await picture(page);
  expect((await picture(page)).equals(moving)).toBe(false);
});

test('can be reached from the start page, and left', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Creature review' }).click();
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 20_000,
  });
  await page.getByRole('link', { name: 'Asset Studio' }).click();
  await expect(page.getByRole('heading', { name: 'Asset Studio' })).toBeVisible();
});
