import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures.js';

const geometry = (page: Page) => page.getByRole('table', { name: 'Geometry' });
const status = (page: Page, name: string) => page.getByRole('status', { name, exact: true });
const canvas = (page: Page) => page.locator('canvas');

/** The rendered picture alone. Buttons over it change their look when used. */
async function picture(page: Page) {
  await page.waitForTimeout(400);
  return canvas(page).screenshot({ style: 'button { display: none !important }' });
}
const isSame = (a: Buffer, b: Buffer) => a.equals(b);

async function open(page: Page, asset: string) {
  await page.goto(`/asset-studio?asset=${asset}`);
  await expect(geometry(page)).not.toContainText('not loaded', { timeout: 15_000 });
}

test('switches between models on one canvas', async ({ page }) => {
  const models: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('.glb')) models.push(request.url());
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Asset Studio' }).click();
  await expect(page.getByRole('img', { name: 'Preview of Column test' })).toBeVisible();
  expect(models).toEqual([]);

  const pictures: Buffer[] = [];
  await canvas(page).evaluate((element) => {
    element.dataset['original'] = 'yes';
  });
  for (const [name, triangles] of [
    ['Column test', 156],
    ['Geometry test', 124],
    ['Column test', 156],
  ] as const) {
    await page.getByRole('button', { name }).click();
    await expect(geometry(page).getByRole('row', { name: 'Triangles' })).toHaveText(
      `Triangles${triangles}${triangles}`,
    );
    pictures.push(await picture(page));
  }
  const [column, shapes, columnAgain] = pictures as [Buffer, Buffer, Buffer];
  expect(isSame(column, shapes)).toBe(false);
  expect(isSame(column, columnAgain)).toBe(true);
  await expect(canvas(page)).toHaveCount(1);
  await expect(canvas(page)).toHaveAttribute('data-original', 'yes');
  await expect(page).toHaveURL(/\?asset=column-test$/);
  await expect(page.getByRole('region', { name: 'Animation' })).toHaveCount(0);
});

test('orbits, zooms, pans and frames the model again', async ({ page }) => {
  await open(page, 'column-test');
  const framed = await picture(page);
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('There is no canvas');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];

  const drag = async (button: 'left' | 'right') => {
    await page.mouse.move(x, y);
    await page.mouse.down({ button });
    await page.mouse.move(x + 90, y + 40, { steps: 5 });
    await page.mouse.up({ button });
  };
  for (const change of [
    () => drag('left'),
    () => drag('right'),
    async () => {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 400);
    },
  ]) {
    await change();
    await page.waitForTimeout(600);
    expect(isSame(await picture(page), framed)).toBe(false);
    await page.getByRole('button', { name: 'Reset camera' }).click();
    await expect.poll(async () => isSame(await picture(page), framed)).toBe(true);
  }
});

test('changes how the model is shown', async ({ page }) => {
  await open(page, 'geometry-test');
  let previous = await picture(page);
  for (const name of ['Wireframe', 'Ground grid', 'Axes: X red, Y green, Z blue']) {
    await page.getByRole('checkbox', { name }).click();
    const next = await picture(page);
    expect(isSame(next, previous), name).toBe(false);
    previous = next;
  }
  await page.getByRole('combobox', { name: 'Background' }).selectOption('light');
  expect(isSame(await picture(page), previous)).toBe(false);
  await page.getByRole('checkbox', { name: 'Rotate the model' }).click();
  const rotating = await picture(page);
  expect(isSame(await picture(page), rotating)).toBe(false);
});

test('plays, pauses, ends and restarts an animation', async ({ page }) => {
  await open(page, 'animation-test');
  await expect(status(page, 'Playback')).toHaveText('playing');
  const moving = await picture(page);
  expect(isSame(await picture(page), moving)).toBe(false);

  await page.getByRole('button', { name: 'Pause' }).click();
  const paused = await picture(page);
  expect(isSame(await picture(page), paused)).toBe(true);

  await page.getByRole('checkbox', { name: 'Loop' }).uncheck();
  await page.getByRole('combobox', { name: 'Speed' }).selectOption('2×');
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect(status(page, 'Playback')).toHaveText('finished', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(status(page, 'Playback')).toHaveText('playing');
});

test('follows the graphics settings and full screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Graphics quality' }).selectOption('low');
  await page.getByRole('combobox', { name: 'Render scale' }).selectOption('50%');
  await open(page, 'column-test');
  const size = () =>
    canvas(page).evaluate((element: HTMLCanvasElement) => ({
      ratio: element.width / element.clientWidth,
      width: element.clientWidth,
    }));
  // 20 rem on both sides.
  expect(await size()).toEqual({ ratio: 0.5, width: 1280 - 640 });
  await page.getByRole('button', { name: 'Hide panels' }).click();
  await expect.poll(size).toEqual({ ratio: 0.5, width: 1280 });

  await page.getByRole('button', { name: 'Toggle fullscreen' }).click();
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement))
    .toBe(true);
  await page.getByRole('button', { name: 'Show panels' }).click();
  await expect(geometry(page)).not.toContainText('not loaded');
});

test('explains missing and damaged files, and recovers', async ({ page }) => {
  await page.route('**/previews/**', (route) => route.fulfill({ status: 404 }));
  await page.route('**/geometry-test.glb', (route) => route.fulfill({ body: 'damaged file' }));
  await page.route('**/column-test.glb', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );
  await page.goto('/asset-studio?asset=geometry-test');
  await expect(page.getByRole('alert')).toContainText('is not a GLB file');
  await expect(page.getByRole('button', { name: 'Column test' })).toContainText('No preview');
  await page.getByRole('button', { name: 'Column test' }).click();
  await expect(page.getByRole('alert')).toContainText('does not exist');

  await page.unrouteAll();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(geometry(page)).not.toContainText('not loaded');
  await expect(page.getByRole('alert')).toHaveCount(0);
});
