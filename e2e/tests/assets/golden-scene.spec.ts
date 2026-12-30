import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures.js';

/*
 * GR-09 in the real renderer. Also writes the pictures for the review to tools/assets/output/golden-scene.
 * Clouds stand still and animations are stopped, so equal scenes give equal pictures.
 */
const output = path.join(import.meta.dirname, '../../../tools/assets/output/golden-scene');
const PANEL = 320;

test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function open(page: Page, width = 1280, height = 720) {
  await page.setViewportSize({ width: width + PANEL, height });
  await page.goto('/golden-scene');
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 30_000,
  });
  await toggle(page, 'Play', false);
}
const choose = (page: Page, name: string, option: string) =>
  page.getByRole('combobox', { name, exact: true }).selectOption({ label: option });
const toggle = (page: Page, name: string, isOn: boolean) =>
  page.getByRole('checkbox', { name, exact: true }).setChecked(isOn);
const stopAt = (page: Page, moment: number) =>
  page.getByRole('slider', { name: 'Moment, %' }).fill(String(moment));

async function picture(page: Page, name?: string) {
  // Transitions of the camera, the fog and faded scenery end within this time, even on the CPU.
  await page.waitForTimeout(3000);
  return page.locator('canvas').screenshot({
    ...(name && { path: path.join(output, `${name}.png`) }),
    style: 'button { display: none !important }',
  });
}

/** Without the panel, at exactly the size of a screen. */
async function screen(page: Page, name: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.getByRole('button', { name: 'Hide panel' }).click();
  await picture(page, name);
  await page.getByRole('button', { name: 'Show panel' }).click();
}

test('shows the whole board, and every stage of its exploration', async ({ page }) => {
  test.slow();
  await open(page);
  await picture(page, 'board');
  for (const stage of ['arrival', 'at the temple', 'at the wood']) {
    await choose(page, 'Fog', stage);
    await picture(page, `fog-${stage.replaceAll(' ', '-')}`);
  }
});

/** For comparisons: the CPU may draw less than one picture per second, so transitions end late. */
async function settledPicture(page: Page, name?: string) {
  let last = await picture(page, name);
  await expect
    .poll(
      async () => {
        const before = last;
        last = await picture(page, name);
        return last.equals(before);
      },
      { timeout: 60_000, intervals: [0] },
    )
    .toBe(true);
  return last;
}

test('gives away nothing about what is unknown', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, 960, 600);
  await toggle(page, 'Indicators', false);
  await choose(page, 'Fog', 'arrival');
  const before = await settledPicture(page);
  // The temple and the Minotaur are there, but nobody has seen them.
  await choose(page, 'Temple', 'zeus');
  await toggle(page, 'Axe of the Minotaur', false);
  expect((await settledPicture(page)).equals(before)).toBe(true);
  await choose(page, 'Fog', 'whole board');
  const known = await settledPicture(page);
  await choose(page, 'Temple', 'base');
  expect((await settledPicture(page)).equals(known)).toBe(false);
});

test('keeps characters in view behind trees and buildings', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page);
  for (const place of ['wood', 'behind the temple']) {
    await choose(page, 'Soldier stands', place);
    await choose(page, 'Camera', 'active character');
    const name = `occlusion-${place.replaceAll(' ', '-')}`;
    await toggle(page, 'Fade what covers characters', false);
    const covered = await settledPicture(page, `${name}-off`);
    await toggle(page, 'Fade what covers characters', true);
    expect((await settledPicture(page, `${name}-on`)).equals(covered)).toBe(false);
    // Nothing but the picture changed: without it, everything is as before.
    await toggle(page, 'Fade what covers characters', false);
    expect((await settledPicture(page)).equals(covered)).toBe(true);
  }
});

test('shows characters, creature and combat with the same assets', async ({ page }) => {
  test.slow();
  await open(page);
  await choose(page, 'Camera', 'active character');
  await picture(page, 'soldier-and-philosopher');
  await choose(page, 'Camera', 'character inspection');
  await picture(page, 'inspection');
  await choose(page, 'Mode', 'combat');
  await picture(page, 'combat');
  await choose(page, 'Camera', 'creature comparison');
  await picture(page, 'soldier-and-minotaur');
  await choose(page, 'Camera', 'combat overview');
  await choose(page, 'Party', 'four');
  await toggle(page, 'Movement overlays', true);
  await picture(page, 'combat-movement');
});

test('dedicates the temple, under two skies', async ({ page }) => {
  test.slow();
  await open(page);
  await choose(page, 'Camera', 'architecture');
  const seen: Buffer[] = [];
  for (const temple of ['base', 'zeus', 'ares', 'unfinished']) {
    await choose(page, 'Temple', temple);
    seen.push(await picture(page, `temple-${temple}`));
  }
  expect(new Set(seen.map((each) => each.toString('base64'))).size).toBe(4);
  await choose(page, 'Temple', 'zeus');
  await choose(page, 'Atmosphere', 'divine storm (fixture)');
  await picture(page, 'temple-zeus-storm');
});

test('exchanges equipment, and plays the clips', async ({ page }) => {
  test.slow();
  await open(page, 800, 640);
  await choose(page, 'Camera', 'character inspection');
  const seen: Buffer[] = [];
  const expectNew = (next: Buffer) => {
    expect(seen.some((each) => each.equals(next))).toBe(false);
    seen.push(next);
  };
  expectNew(await picture(page, 'equipment-spear-shield'));
  await choose(page, 'Soldier', 'bronze-xiphos');
  expectNew(await picture(page, 'equipment-sword-shield'));
  await toggle(page, 'Helmet', false);
  expectNew(await picture(page, 'equipment-no-helmet'));
  await choose(page, 'Selected', 'Philosopher');
  await choose(page, 'Philosopher', 'bronze-xiphos');
  expectNew(await picture(page, 'equipment-philosopher-sword'));
  await choose(page, 'Animation', 'walk');
  await stopAt(page, 25);
  expectNew(await picture(page, 'animation-walk'));
  await choose(page, 'Camera', 'creature comparison');
  await choose(page, 'Animation', 'attack');
  await stopAt(page, 50);
  expectNew(await picture(page, 'animation-attack'));
  await toggle(page, 'Play', true);
  const moving = await picture(page);
  expect((await picture(page)).equals(moving)).toBe(false);
});

test('fills large screens, and full screen', async ({ page }) => {
  test.slow();
  await open(page);
  await choose(page, 'Fog', 'at the temple');
  await screen(page, 'screen-1080p', 1920, 1080);
  await screen(page, 'screen-1440p', 2560, 1440);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByRole('button', { name: 'Hide panel' }).click();
  await page.getByRole('button', { name: 'Toggle fullscreen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(output, 'full-screen.png') });
});

test('frees what it no longer shows', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, 640, 480);
  const read = async (label: string) =>
    Number(await page.getByRole('status', { name: label, exact: true }).innerText());
  const resources = async () => {
    await picture(page);
    return { geometries: await read('Geometries'), textures: await read('Textures') };
  };
  const visitAll = async () => {
    await choose(page, 'Mode', 'combat');
    await choose(page, 'Atmosphere', 'divine storm (fixture)');
    await picture(page);
    await choose(page, 'Mode', 'exploration');
    await choose(page, 'Fog', 'at the wood');
    await picture(page);
    await choose(page, 'Atmosphere', 'mediterranean day');
    await choose(page, 'Fog', 'whole board');
  };
  // Models of both modes stay loaded, so only the second round shows what is left behind.
  await visitAll();
  const first = await resources();
  expect(first.geometries).toBeGreaterThan(0);
  await visitAll();
  await visitAll();
  expect(await resources()).toEqual(first);
});

test('can be reached from the start page, and left', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Golden Scene' }).click();
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 30_000,
  });
  await page.getByRole('link', { name: 'Diagnostics and display settings' }).click();
  await expect(page.getByRole('link', { name: 'Golden Scene' })).toBeVisible();
});

/*
 * Numbers only mean something without other tests beside them:
 * GOLDEN_PERFORMANCE=1 playwright test --config playwright.assets.config.ts --workers=1 --grep "measures"
 */
test('measures the six workloads', async ({ page }) => {
  test.skip(!process.env['GOLDEN_PERFORMANCE'], 'Only alone, with GOLDEN_PERFORMANCE=1');
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/golden-scene');
  await expect(page.getByRole('status', { name: 'Models' })).toHaveText('Models: ready', {
    timeout: 30_000,
  });
  const results: Record<string, Record<string, string>> = {};
  const measure = async (name: string) => {
    // The first samples still contain the change and new shaders.
    await page.waitForTimeout(12_000);
    const rows = page.getByRole('region', { name: 'Rendering' });
    results[name] = { all: (await rows.innerText()).replaceAll(/\s*\n\s*/g, ' | ') };
  };
  await toggle(page, 'Fade what covers characters', false);
  await toggle(page, 'Play', false);
  await measure('1 exploration without fog');
  await choose(page, 'Fog', 'at the temple');
  await measure('2 exploration with fog');
  await choose(page, 'Fog', 'whole board');
  await choose(page, 'Soldier stands', 'behind the temple');
  await toggle(page, 'Fade what covers characters', true);
  await measure('3 occlusion');
  await toggle(page, 'Fade what covers characters', false);
  await choose(page, 'Party', 'four');
  await toggle(page, 'Play', true);
  await measure('4 five animated characters');
  await choose(page, 'Mode', 'combat');
  await toggle(page, 'Fade what covers characters', true);
  await measure('5 combat');
  await choose(page, 'Mode', 'exploration');
  await choose(page, 'Fog', 'at the wood');
  await toggle(page, 'Movement overlays', true);
  await measure('6 everything');
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, 'performance.json'), JSON.stringify(results, null, 2));
});
