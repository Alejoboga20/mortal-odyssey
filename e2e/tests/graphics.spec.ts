import { expect, test } from './fixtures.js';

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

  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  // The object rotates, so consecutive frames differ once the scene is drawn.
  const first = await canvas.screenshot();
  await expect
    .poll(async () => (await canvas.screenshot()).equals(first), { timeout: 15_000 })
    .toBe(false);

  // Once paused, frames must be identical: the difference above came from the animation.
  await page.getByRole('button', { name: 'Pause rotation' }).click();
  await page.waitForTimeout(500);
  const paused = await canvas.screenshot({ path: testInfo.outputPath('scene.png') });
  await testInfo.attach('scene', { body: paused, contentType: 'image/png' });
  expect((await canvas.screenshot()).equals(paused)).toBe(true);
});
