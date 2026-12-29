import path from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures.js';

/*
 * GR-02 in the real renderer. Also writes the pictures for the review to
 * tools/assets/output/philosopher-review.
 */
const output = path.join(import.meta.dirname, '../../../tools/assets/output/philosopher-review');

async function open(page: Page) {
  await page.setViewportSize({ width: 900 + 320, height: 900 });
  await page.goto('/philosopher-review');
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 20_000,
  });
}
const choose = (page: Page, name: string, option: string) =>
  page.getByRole('combobox', { name }).selectOption(option);
/** Stops at a moment of the current clip, in percent. */
const stopAt = async (page: Page, moment: number) => {
  await page.getByRole('slider', { name: 'Moment, %' }).fill(String(moment));
  // A slider that is already there reports no change.
  await page.getByRole('checkbox', { name: 'Play' }).uncheck();
};

/** Takes a picture that must differ from all before it. */
function album(page: Page) {
  const seen: Buffer[] = [];
  return async (name: string) => {
    // Camera transitions end within this time.
    await page.waitForTimeout(700);
    const picture = await page.locator('canvas').screenshot({
      path: path.join(output, `${name}.png`),
      style: 'button { display: none !important }',
    });
    expect(
      seen.some((each) => each.equals(picture)),
      name,
    ).toBe(false);
    seen.push(picture);
  };
}

test('stands beside the soldier, with every item and from every side', async ({ page }) => {
  test.slow();
  await open(page);
  const picture = album(page);
  await stopAt(page, 0);
  await picture('pair');
  // With the panel, whose figures come once per second.
  await expect(page.getByRole('status', { name: 'Right hand' })).toContainText('0.000 mm off');
  await page.screenshot({ path: path.join(output, 'page.png') });
  await choose(page, 'Framing', 'board');
  await picture('board');
  await choose(page, 'Appearance', 'character-philosopher-young');
  await choose(page, 'Framing', 'pair');
  await picture('pair-young');
  await choose(page, 'Framing', 'face');
  await picture('face-young');
  await choose(page, 'Appearance', 'character-philosopher');
  await page.getByRole('checkbox', { name: 'Beside the soldier' }).uncheck();
  await picture('face');
  for (const item of ['weapon-philosophical-tome', 'weapon-bronze-xiphos', 'none']) {
    await choose(page, 'Primary hand', item);
    for (const framing of ['front', 'three-quarter', 'rear', 'above']) {
      await choose(page, 'Framing', framing);
      await picture(`${item.replace('weapon-', '')}-${framing}`);
    }
  }
});

test('plays the shared clips and its own', async ({ page }) => {
  test.slow();
  await open(page);
  const picture = album(page);
  await page.getByRole('checkbox', { name: 'Beside the soldier' }).uncheck();
  await choose(page, 'Framing', 'three-quarter');
  for (const [clip, moments] of [
    ['idle', [0]],
    ['walk', [0, 25, 50]],
    ['melee-tome', [36, 50, 57, 68]],
    ['idle-ponder', [0, 25]],
  ] as const) {
    await choose(page, 'Clip', clip);
    for (const moment of moments) {
      await stopAt(page, moment);
      await picture(`${clip}-${moment}`);
    }
  }
  await choose(page, 'Primary hand', 'weapon-bronze-xiphos');
  await choose(page, 'Clip', 'melee-attack');
  await stopAt(page, 53);
  await picture('melee-attack-53');
  await page.getByRole('checkbox', { name: 'Play' }).check();
  await picture('playing-1');
  await picture('playing-2');
});

test('changes between tome and xiphos, back and forth, in every clip', async ({ page }) => {
  test.slow();
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await open(page);
  await page.getByRole('checkbox', { name: 'Beside the soldier' }).uncheck();
  await choose(page, 'Framing', 'three-quarter');
  const pictures = new Map<string, Buffer>();
  for (const [tomeClip, xiphosClip, moment] of [
    ['idle', 'idle', 0],
    ['walk', 'walk', 25],
    ['melee-tome', 'melee-attack', 53],
  ] as const) {
    // The second round must give the pictures of the first.
    for (const round of [1, 2]) {
      for (const [item, clip] of [
        ['weapon-philosophical-tome', tomeClip],
        ['weapon-bronze-xiphos', xiphosClip],
      ] as const) {
        const name = `switch-${clip}-${item.replace('weapon-', '')}`;
        // Changes hands while the clip runs, and holds on for more than a whole clip.
        await choose(page, 'Primary hand', item);
        await choose(page, 'Clip', clip);
        await page.getByRole('checkbox', { name: 'Play' }).check();
        await page.waitForTimeout(1600);
        await stopAt(page, moment);
        await page.waitForTimeout(400);
        await expect(page.getByRole('status', { name: 'Right hand' })).toHaveText(
          `Right hand: ${item}, 0.000 mm off`,
        );
        const picture = await page.locator('canvas').screenshot({
          path: path.join(output, `${name}.png`),
          style: 'button { display: none !important }',
        });
        const first = pictures.get(name);
        if (round === 2) expect(first?.equals(picture), name).toBe(true);
        else {
          expect(
            [...pictures.values()].some((each) => each.equals(picture)),
            name,
          ).toBe(false);
          pictures.set(name, picture);
        }
      }
    }
  }
  await choose(page, 'Primary hand', 'none');
  await expect(page.getByRole('status', { name: 'Right hand' })).toHaveText(
    'Right hand: nothing, 0.000 mm off',
  );
  expect(problems).toEqual([]);
});

test('can be reached from the start page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Philosopher review' }).click();
  await expect(page.getByRole('heading', { name: 'Philosopher review' })).toBeVisible();
});
