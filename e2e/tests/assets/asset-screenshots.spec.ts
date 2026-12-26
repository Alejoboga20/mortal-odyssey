import { readFileSync } from 'node:fs';
import path from 'node:path';

import { assetManifestSchema } from '@mortal-odyssey/contracts';

import { expect, test } from '../fixtures.js';

/*
 * Shows every registered asset as Three.js renders it, for reviews. Also run on its own:
 * `pnpm assets:screenshot`, or `pnpm assets:screenshot --grep <asset>` for one.
 */
const root = path.join(import.meta.dirname, '../../..');
const { assets } = assetManifestSchema.parse(
  JSON.parse(readFileSync(path.join(root, 'apps/web/public/assets/manifest.json'), 'utf8')),
);

for (const { id, runtime } of assets) {
  test(id, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto(`/asset-studio?asset=${id}`);
    const geometry = page.getByRole('table', { name: 'Geometry' });
    await expect(geometry).not.toContainText('not loaded', { timeout: 15_000 });
    await expect(geometry).not.toContainText('differs');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(runtime, 'the manifest has no statistics').toBeDefined();

    const file = path.join(root, 'tools/assets/output', id, 'browser.png');
    const canvas = page.locator('canvas');
    await page.waitForTimeout(300);
    // Only what is rendered, without the buttons over it.
    await canvas.screenshot({ path: file, style: 'button { display: none !important }' });
    console.log(path.relative(root, file));
  });
}
