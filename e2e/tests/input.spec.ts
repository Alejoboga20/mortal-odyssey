import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.js';

/*
 * The controllers here are simulated by replacing `navigator.getGamepads`. These tests run in
 * a real browser, but they prove nothing about physical controllers: see docs/INPUT_SYSTEM.md.
 */
interface SimulatedPad {
  buttons: number[];
  axes: number[];
  isConnected: boolean;
}
declare global {
  interface Window {
    simulatedPads: SimulatedPad[];
  }
}

const FACE_BOTTOM = 0;
const FACE_RIGHT = 1;

async function simulateControllers(page: Page, count: number) {
  await page.addInitScript((padCount) => {
    window.simulatedPads = Array.from({ length: padCount }, () => ({
      buttons: Array<number>(17).fill(0),
      axes: [0, 0, 0, 0],
      isConnected: true,
    }));
    navigator.getGamepads = () =>
      window.simulatedPads.map((pad, index) =>
        pad.isConnected
          ? ({
              id: 'Simulated controller (STANDARD GAMEPAD Vendor: 0000 Product: 0000)',
              index,
              mapping: 'standard',
              connected: true,
              timestamp: 0,
              axes: pad.axes,
              buttons: pad.buttons.map((value) => ({ value, pressed: value > 0, touched: false })),
              vibrationActuator: null,
            } as unknown as Gamepad)
          : null,
      );
  }, count);
}

async function setButton(page: Page, pad: number, button: number, value: number) {
  await page.evaluate(
    ([padIndex, buttonIndex, next]) => {
      const simulated = window.simulatedPads[padIndex];
      if (simulated) simulated.buttons[buttonIndex] = next;
    },
    [pad, button, value] as const,
  );
}

const panel = (page: Page, slot: number) =>
  page.getByRole('region', { name: `Player ${slot}`, exact: true });
const slotStatus = (page: Page, slot: number) =>
  page.getByRole('status', { name: `Player ${slot} status` });
const lamp = (page: Page, slot: number, action: string) =>
  panel(page, slot).locator(`[data-lamp="${action}"]`);

async function join(page: Page, pad: number, slot: number) {
  // Input is read from the start, but joining is only possible once the page is there.
  await expect(slotStatus(page, slot)).toBeVisible();
  await setButton(page, pad, FACE_BOTTOM, 1);
  await expect(slotStatus(page, slot)).toHaveText('Connected');
  await setButton(page, pad, FACE_BOTTOM, 0);
}

test('four simulated controllers join and act independently', async ({ page }, testInfo) => {
  await simulateControllers(page, 4);
  await page.goto('/controllers');
  await expect(page.getByRole('status', { name: 'Connected controllers' })).toHaveText('4 / 4');
  for (const pad of [0, 1, 2, 3]) await join(page, pad, pad + 1);

  await setButton(page, 1, FACE_RIGHT, 1);
  await page.evaluate(() => {
    const [first, , , fourth] = window.simulatedPads;
    if (first) first.axes = [0.7, -0.7, 0, 0];
    if (fourth) fourth.buttons[7] = 0.8;
  });
  await expect(lamp(page, 2, 'CANCEL')).toHaveAttribute('data-active', 'true');
  await expect(lamp(page, 1, 'CANCEL')).toHaveAttribute('data-active', 'false');
  await expect(lamp(page, 1, 'NAVIGATE_UP')).toHaveAttribute('data-active', 'true');
  await expect(lamp(page, 4, 'PRIMARY_ACTION')).toHaveAttribute('data-active', 'true');
  // The page scrolls inside the application shell, so only a tall window shows all of it.
  await page.setViewportSize({ width: 1280, height: 1950 });
  await page.screenshot({ path: testInfo.outputPath('four-controllers.png') });
});

test('a disconnected controller keeps its slot until it joins again', async ({ page }) => {
  await simulateControllers(page, 2);
  await page.goto('/controllers');
  await join(page, 0, 1);
  await join(page, 1, 2);

  const setConnected = (isConnected: boolean) =>
    page.evaluate((next) => {
      const [first] = window.simulatedPads;
      if (first) first.isConnected = next;
    }, isConnected);
  await setConnected(false);
  await expect(slotStatus(page, 1)).toHaveText('Disconnected, slot reserved');
  await setConnected(true);
  await expect(page.getByRole('status', { name: 'Connected controllers' })).toHaveText('2 / 4');
  await expect(slotStatus(page, 1)).toHaveText('Disconnected, slot reserved');
  await join(page, 0, 1);
});

test('keyboard and mouse join and act as one device', async ({ page }) => {
  await page.goto('/controllers');
  await page.getByText('Advanced').click();
  await expect(page.getByRole('status', { name: 'Reading input' })).toHaveText('yes');
  await page.getByText('Advanced').click();
  await panel(page, 1).getByRole('button', { name: 'Wait for device' }).click();
  await page.keyboard.press('Enter');
  await expect(slotStatus(page, 1)).toHaveText('Connected');

  await page.keyboard.down('KeyW');
  await expect(lamp(page, 1, 'NAVIGATE_UP')).toHaveAttribute('data-active', 'true');
  await page.keyboard.up('KeyW');
  await expect(lamp(page, 1, 'NAVIGATE_UP')).toHaveAttribute('data-active', 'false');

  await page.getByRole('heading', { name: 'Mortal Odyssey' }).hover();
  await page.mouse.down();
  await expect(lamp(page, 1, 'PRIMARY_ACTION')).toHaveAttribute('data-active', 'true');
  await page.mouse.up();
  await expect(lamp(page, 1, 'PRIMARY_ACTION')).toHaveAttribute('data-active', 'false');
});

test('warns when opened over plain HTTP from a hostname', async ({ page, baseURL }, testInfo) => {
  const url = new URL('/controllers', baseURL);
  await page.goto(url.href);
  await page.getByText('Advanced').click();
  await expect(page.getByRole('status', { name: 'Secure context' })).toHaveText('yes');
  await expect(page.getByRole('alert')).toHaveCount(0);

  url.hostname = 'homelab.test';
  await page.goto(url.href);
  await page.getByText('Advanced').click();
  await expect(page.getByRole('status', { name: 'Secure context' })).toHaveText('no');
  await expect(page.getByRole('alert')).toContainText('is not a secure context');
  await page.getByRole('heading', { name: 'Mortal Odyssey' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('insecure-origin.png') });
});
