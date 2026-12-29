import path from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures.js';

/*
 * The fixture of GR-04, forest tiles between plains. Also writes the pictures for the review to
 * tools/assets/output/forest-review.
 */
const output = path.join(import.meta.dirname, '../../../tools/assets/output/forest-review');

// They share nothing, and the pictures take most of the time.
test.describe.configure({ mode: 'parallel' });

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width: width + 320, height });
  await page.goto('/forest-review');
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 20_000,
  });
}
const choose = (page: Page, name: string, option: string) =>
  page.getByRole('combobox', { name }).selectOption(option);

async function picture(page: Page, name: string) {
  // Camera transitions end within this time.
  await page.waitForTimeout(900);
  return page.locator('canvas').screenshot({
    path: path.join(output, `${name}.png`),
    style: 'button { display: none !important }',
  });
}

test('shows forest and plains on one board, explored and not', async ({ page }) => {
  test.slow();
  await open(page, 1920, 1080);
  const whole = await picture(page, 'board');
  await page.getByRole('checkbox', { name: 'Movement overlays' }).check();
  const movement = await picture(page, 'board-movement');
  expect(movement.equals(whole)).toBe(false);
  await page.getByRole('checkbox', { name: 'Movement overlays' }).uncheck();
  await page.getByRole('checkbox', { name: 'Partly explored' }).check();
  expect((await picture(page, 'board-fog')).equals(whole)).toBe(false);
});

test('shows the soldier among the trees from every side', async ({ page }) => {
  test.slow();
  await open(page, 1200, 900);
  await choose(page, 'Framing', 'soldier');
  const seen: Buffer[] = [];
  for (const turn of [0, 1, 2, 3, 4, 5]) {
    await choose(page, 'Turn', String(turn));
    const next = await picture(page, `soldier-${turn * 60}`);
    expect(seen.some((each) => each.equals(next))).toBe(false);
    seen.push(next);
  }
});

test('shows how plains and forest meet', async ({ page }) => {
  test.slow();
  await open(page, 1200, 900);
  await page.getByRole('checkbox', { name: 'Soldier' }).uncheck();
  await page.getByRole('checkbox', { name: 'Selection indicator' }).uncheck();
  await choose(page, 'Framing', 'transition');
  const transition = await picture(page, 'transition');
  await choose(page, 'Framing', 'comparison');
  expect((await picture(page, 'comparison')).equals(transition)).toBe(false);
  await expect(page.getByRole('region', { name: 'Rendering' })).toContainText(/Draw calls\s*\d+/);
  console.log(
    (await page.getByRole('region', { name: 'Rendering' }).innerText()).replace(/\s+/g, ' '),
  );
});

test('can be reached from the start page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Forest review' }).click();
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 20_000,
  });
  await expect(page.locator('canvas')).toHaveCount(1);
});
