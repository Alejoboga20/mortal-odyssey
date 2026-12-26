import { expect, test } from '../fixtures.js';

test('explains missing WebGL and keeps the controls working', async ({ page }) => {
  await page.goto('/board-sandbox');
  await expect(page.getByRole('alert')).toContainText('3D rendering is unavailable');
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Draw calls' })).toHaveText('none');

  await page.keyboard.press('Enter');
  await expect(page.getByRole('status', { name: 'Active device' })).toHaveText(
    'Keyboard and mouse',
  );
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('status', { name: 'Cursor' })).toHaveText('q 0, r 0');
});
