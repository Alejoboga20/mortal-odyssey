import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures.js';

/*
 * The temple (GR-05) in the real renderer. Also writes the pictures for the review to
 * tools/assets/output/temple-review.
 */
const output = path.join(import.meta.dirname, '../../../tools/assets/output/temple-review');

async function open(page: Page) {
  await page.setViewportSize({ width: 1600 + 320, height: 1000 });
  await page.goto('/temple-review');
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

test('replaces the temple in the same place, and hides its ornaments', async ({ page }) => {
  test.slow();
  await open(page);
  await choose(page, 'Framing', 'temple');
  const seen: Buffer[] = [];
  for (const variant of ['base', 'zeus', 'ares', 'unfinished']) {
    await choose(page, 'Variant', `building-temple-${variant}`);
    const next = await picture(page, `temple-${variant}`);
    expect(seen.some((each) => each.equals(next))).toBe(false);
    seen.push(next);
  }
  // What remains without ornaments is the same building, whatever variant it belongs to.
  await page.getByRole('checkbox', { name: 'Ornaments' }).uncheck();
  const bare: Buffer[] = [];
  for (const variant of ['zeus', 'ares']) {
    await choose(page, 'Variant', `building-temple-${variant}`);
    bare.push(await picture(page, `bare-${variant}`));
  }
  expect(bare[0]?.equals(bare[1] ?? Buffer.alloc(0))).toBe(true);
});

test('shows the temples next to each other and from every side', async ({ page }) => {
  test.slow();
  await open(page);
  await picture(page, 'board-base');
  await choose(page, 'Framing', 'soldier');
  await picture(page, 'soldier-base');
  await page.getByRole('checkbox', { name: 'Soldier' }).uncheck();
  for (const framing of ['front', 'rear', 'roof']) {
    await choose(page, 'Framing', framing);
    await picture(page, `${framing}-base`);
  }
  await page.getByRole('checkbox', { name: 'Soldier' }).check();
  await choose(page, 'Framing', 'board');
  await choose(page, 'Layout', 'comparison');
  await picture(page, 'comparison');
  // The ordinary zoom of the board, from its other sides.
  for (const turn of ['90', '180', '270']) {
    await choose(page, 'Framing', `board-${turn}`);
    await picture(page, `comparison-${turn}`);
  }
});

test('reports what it costs to draw each temple', async ({ page }) => {
  test.slow();
  await open(page);
  const value = (name: string) => page.getByRole('status', { name });
  const measured: Record<string, { drawCalls: number; triangles: number }> = {};
  let previous = '-';
  const measure = async (name: string) => {
    await expect(value('Triangles')).not.toHaveText(previous, { timeout: 20_000 });
    previous = (await value('Triangles').textContent()) ?? '';
    measured[name] = {
      drawCalls: Number(await value('Draw calls').textContent()),
      triangles: Number(previous),
    };
    await expect(value('Frames per second')).toHaveText(/^\d+$/);
  };
  await measure('base');
  for (const variant of ['zeus', 'ares', 'unfinished']) {
    await choose(page, 'Variant', `building-temple-${variant}`);
    await measure(variant);
  }
  await choose(page, 'Layout', 'comparison');
  await measure('comparison');
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, 'metrics.json'), JSON.stringify(measured, null, 2));
  for (const { drawCalls, triangles } of Object.values(measured)) {
    expect(drawCalls).toBeGreaterThan(0);
    expect(triangles).toBeGreaterThan(0);
  }
});
