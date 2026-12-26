import { expect, test } from './fixtures.js';

test('explains missing WebGL and keeps the rest of the page working', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('3D rendering is unavailable');
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Backend' })).toHaveText('up');
});

test('the Asset Studio still describes assets', async ({ page }) => {
  await page.goto('/asset-studio');
  await page.getByRole('button', { name: 'Column test' }).click();
  await expect(page.getByRole('alert')).toContainText('3D rendering is unavailable');
  await expect(page.getByRole('table', { name: 'Geometry' })).toContainText('156not loaded');
  await expect(page.getByRole('img', { name: 'Preview of Column test' })).toBeVisible();
});
