import { expect, test } from './fixtures.js';

test('explains missing WebGL and keeps the rest of the page working', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('3D rendering is unavailable');
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Backend' })).toHaveText('up');
});
