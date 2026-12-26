import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.js';

const canvasSize = (page: Page) =>
  page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]);

test('renders and animates the diagnostic scene', async ({ page }, testInfo) => {
  await page.goto('/');

  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : null;
  });
  testInfo.annotations.push({ type: 'WebGL renderer', description: renderer ?? 'none' });
  console.log(`WebGL renderer: ${renderer ?? 'none'}`);
  expect(renderer, 'this browser provides no WebGL 2, so nothing was verified').not.toBeNull();

  // The canvas fills the window, so without the panel nothing else changes in its picture.
  await page.getByRole('button', { name: 'Hide panel' }).click();
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  // The object rotates, so consecutive frames differ once the scene is drawn.
  const first = await canvas.screenshot();
  await expect
    .poll(async () => (await canvas.screenshot()).equals(first), { timeout: 15_000 })
    .toBe(false);

  // Once paused, frames must be identical: the difference above came from the animation.
  await page.getByRole('button', { name: 'Show panel' }).click();
  await page.getByRole('button', { name: 'Pause rotation' }).click();
  await page.getByRole('button', { name: 'Hide panel' }).click();
  await page.waitForTimeout(500);
  const paused = await canvas.screenshot({ path: testInfo.outputPath('scene.png') });
  await testInfo.attach('scene', { body: paused, contentType: 'image/png' });
  expect((await canvas.screenshot()).equals(paused)).toBe(true);
});

test('renders as many pixels as the settings allow', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const resolution = page.getByRole('status', { name: 'Rendering resolution' });
  await expect(resolution).toHaveText('1280 × 720');

  await page.getByRole('combobox', { name: 'Render scale' }).selectOption('50%');
  await expect(resolution).toHaveText('640 × 360');
  expect(await canvasSize(page)).toEqual([640, 360]);
  await page.getByRole('combobox', { name: 'Render scale' }).selectOption('100%');

  // A 4K screen without scaling. The canvas still covers it.
  await page.setViewportSize({ width: 3840, height: 2160 });
  for (const [quality, width, height] of [
    ['low', 1920, 1080],
    ['medium', 2560, 1440],
    ['high', 3840, 2160],
  ] as const) {
    await page.getByRole('combobox', { name: 'Graphics quality' }).selectOption(quality);
    await expect(resolution).toHaveText(`${width} × ${height}`);
    expect(await canvasSize(page)).toEqual([width, height]);
  }
  const box = await page.locator('canvas').boundingBox();
  expect(box).toEqual({ x: 0, y: 0, width: 3840, height: 2160 });
});

test('low quality draws no shadow, and presets change without a new canvas', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Pause rotation' }).click();
  const canvas = page.locator('canvas');
  await canvas.evaluate((element) => {
    element.dataset['original'] = 'yes';
  });
  const quality = page.getByRole('combobox', { name: 'Graphics quality' });
  // Only the scene, beside the panel, whose own text changes too.
  const capture = async (name: string) => {
    await page.waitForTimeout(500);
    return page.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      clip: { x: 500, y: 100, width: 780, height: 600 },
    });
  };
  const withShadow = await capture('medium');
  await quality.selectOption('low');
  const withoutShadow = await capture('low');
  expect(withoutShadow.equals(withShadow)).toBe(false);
  await quality.selectOption('high');
  await capture('high');
  await expect(canvas).toHaveAttribute('data-original', 'yes');
});
