import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.js';

/*
 * Headless Chromium runs the real Fullscreen API but has no screen to fill, and it cannot
 * install applications. See "Manual verification" in docs/DISPLAY_SYSTEM.md for the rest.
 */
const status = (page: Page, name: string) => page.getByRole('status', { name, exact: true });
const isFullscreen = (page: Page) =>
  page.evaluate(() => document.fullscreenElement === document.documentElement);

test('enters and leaves full screen with a click, a key and the panel', async ({ page }) => {
  await page.goto('/');
  await expect(status(page, 'Fullscreen')).toHaveText('off');
  const toggle = page.getByRole('button', { name: 'Toggle fullscreen' });

  await toggle.click();
  await expect(status(page, 'Fullscreen')).toHaveText('application');
  expect(await isFullscreen(page)).toBe(true);
  await toggle.click();
  await expect(status(page, 'Fullscreen')).toHaveText('off');

  await page.keyboard.press('KeyV');
  await expect(status(page, 'Fullscreen')).toHaveText('application');
  await page.getByRole('button', { name: 'Exit fullscreen' }).click();
  await expect(status(page, 'Fullscreen')).toHaveText('off');
  expect(await isFullscreen(page)).toBe(false);
});

test('never enters full screen by itself, and asks for a click', async ({ page }) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false }));
    const pad = {
      id: 'Simulated controller (STANDARD GAMEPAD Vendor: 0000 Product: 0000)',
      index: 0,
      mapping: 'standard',
      connected: true,
      axes: [0, 0, 0, 0],
      buttons,
    };
    navigator.getGamepads = () => [pad as unknown as Gamepad];
    // Playwright's own scripts count as user activation, so only believe a real click here.
    const activation = { isActive: false, hasBeenActive: false };
    Object.defineProperty(navigator, 'userActivation', { value: activation });
    window.addEventListener(
      'pointerdown',
      (event) => {
        activation.isActive = event.isTrusted;
      },
      { capture: true },
    );
    Object.assign(window, {
      pressRightStick: () => {
        buttons[11] = { value: 1, pressed: true };
      },
    });
  });
  await page.goto('/controllers');
  await expect(status(page, 'Connected controllers')).toHaveText('1 / 4');
  expect(await isFullscreen(page)).toBe(false);

  await page.evaluate(() => {
    (window as unknown as { pressRightStick: () => void }).pressRightStick();
  });
  const notice = page.getByRole('region', { name: 'Fullscreen notice' });
  await expect(notice).toContainText('A controller button does not count');
  await notice.getByRole('button', { name: 'Go fullscreen' }).click();
  await expect.poll(() => isFullscreen(page)).toBe(true);
  await expect(notice).toHaveCount(0);

  // Pages of the application replace each other without leaving full screen.
  await page.getByRole('link', { name: 'Start page' }).click();
  await expect(status(page, 'Fullscreen')).toHaveText('application');
});

test('keeps preferences after a reload, and resets them', async ({ page }) => {
  await page.goto('/');
  const quality = page.getByRole('combobox', { name: 'Graphics quality' });
  await expect(quality).toHaveValue('medium');
  await quality.selectOption('high');
  await page.getByRole('combobox', { name: 'Interface scale' }).selectOption('125%');
  await page.reload();
  await expect(quality).toHaveValue('high');
  await expect(page.locator('html')).toHaveCSS('font-size', '20px');

  await page.getByRole('button', { name: 'Reset display preferences' }).click();
  await expect(quality).toHaveValue('medium');
  await expect(page.locator('html')).toHaveCSS('font-size', '16px');
});

test('starts with damaged preferences', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mortal-odyssey.display', '{"state":{"quality":');
  });
  await page.goto('/');
  await expect(page.getByRole('combobox', { name: 'Graphics quality' })).toHaveValue('medium');
});

test('fills common resolutions without scrolling the document', async ({ page }) => {
  await page.goto('/');
  await expect(status(page, 'Viewport')).toBeVisible();
  for (const [width, height, fontSize] of [
    [1280, 720, '16px'],
    [1920, 1080, '16px'],
    [2560, 1440, '21.3333px'],
    [3840, 2160, '32px'],
    [1024, 768, '16px'],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(status(page, 'Viewport')).toHaveText(`${width} × ${height}`);
    await expect(page.locator('html')).toHaveCSS('font-size', fontSize);
    const root = await page.evaluate(() => {
      const { scrollWidth, scrollHeight } = document.documentElement;
      return [scrollWidth, scrollHeight];
    });
    expect(root).toEqual([width, height]);
  }
});

test('has a manifest without errors, and no service worker', async ({ page }) => {
  await page.goto('/');
  const session = await page.context().newCDPSession(page);
  const manifest = await session.send('Page.getAppManifest');
  expect(manifest.errors).toEqual([]);
  expect(manifest.url).toMatch(/\/manifest\.webmanifest$/);
  for (const icon of ['icon.svg', 'icon-192.png', 'icon-512.png']) {
    const response = await page.request.get(`/icons/${icon}`);
    expect(response.headers()['content-type']).toMatch(/^image\//);
  }
  await expect(status(page, 'Service worker')).toHaveText('none, as intended');
});
