import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures.js';

/** The systems working together on the integration board, rendered on the CPU. */

const status = (page: Page, name: string) => page.getByRole('status', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const canvas = (page: Page) => page.locator('canvas');
const position = (page: Page, character: number) =>
  page.getByTestId(`character-${character}-position`);
const choose = (page: Page, name: string, value: string) =>
  page.getByRole('combobox', { name, exact: true }).selectOption({ value });
const capture = async (page: Page, testInfo: TestInfo, name: string) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
};

/** Zooms in on the middle, and takes the pointer off the board. */
async function zoomIn(page: Page) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('There is no canvas');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -250);
  await page.mouse.move(5, 5);
}

async function open(page: Page) {
  await page.goto('/board-sandbox');
  await expect(status(page, '3D models')).toHaveText('4 instances of 2 models', {
    timeout: 15_000,
  });
  await expect(status(page, 'Draw calls')).not.toHaveText('none');
}

/** See `tap` in board-sandbox.spec.ts. */
async function tap(page: Page, ...keys: string[]) {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(200);
  }
}

test('one player explores with the keyboard', async ({ page }, testInfo) => {
  await open(page);
  await expect(page.getByTestId(/^character-\d-position$/)).toHaveCount(4);
  await capture(page, testInfo, 'start');

  // Joins, moves the cursor to the character and two tiles to the south-west, and chooses that tile.
  await tap(page, 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  await expect(status(page, 'Movement')).toHaveText('within the budget');
  const destination = await status(page, 'Destination').textContent();
  const cost = Number(await status(page, 'Path cost').textContent());
  await zoomIn(page);
  await capture(page, testInfo, 'path');

  await tap(page, 'Enter');
  await expect(position(page, 1)).toHaveText(destination ?? '');
  await expect(status(page, 'Remaining budget')).toHaveText(String(5 - cost));
  await expect(status(page, 'Destination')).toHaveText('none');
  // Confirming again chooses the own tile, where there is nothing to confirm.
  await tap(page, 'Enter', 'Enter');
  await expect(position(page, 1)).toHaveText(destination ?? '');
});

test('opens the crossing, and explores the other bank', async ({ page }, testInfo) => {
  await open(page);
  await choose(page, 'Movement budget', '20');
  // The crossing is east of the character in the middle.
  await tap(page, 'Enter', 'ArrowRight', 'ArrowRight', 'Enter');
  await expect(status(page, 'Terrain')).toHaveText('water');
  await expect(status(page, 'Movement')).toHaveText('no known way there');
  await button(page, 'Open this tile').click();
  await expect(status(page, 'Movement')).toHaveText('within the budget');
  await button(page, 'Confirm movement').click();
  await expect(position(page, 1)).toHaveText('q 1, r 0');
  await page.waitForTimeout(700);
  await zoomIn(page);
  await capture(page, testInfo, 'crossing');

  // With shorter sight, what is further away is only remembered.
  await choose(page, 'Sight radius', '1');
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await tap(page, 'ArrowRight', 'ArrowRight', 'Enter', 'Enter');
  await expect(position(page, 1)).toHaveText('q 3, r 0');
  await page.waitForTimeout(700);
  await button(page, 'Reset camera').click();
  await button(page, 'Hide panels').click();
  await capture(page, testInfo, 'exploration');
  await button(page, 'Show panels').click();

  await page.getByRole('checkbox', { name: 'Whole board, without fog (debug)' }).click();
  await button(page, 'Reset camera').click();
  await capture(page, testInfo, 'whole-board');
  await button(page, 'Reset board').click();
  await expect(position(page, 1)).toHaveText('q 0, r 0');
});

test('four players own one character each, and dice set the budget', async ({ page }, testInfo) => {
  await open(page);
  await choose(page, 'Human players', '4');
  await button(page, 'Character 3').click();
  await expect(status(page, 'Active character')).toHaveText('Character 3, controlled by Player 3');
  await button(page, 'Roll 1d6 as movement budget').click();
  const total = await status(page, 'Total').textContent();
  await expect(status(page, 'Remaining budget')).toHaveText(total ?? '');
  await button(page, 'Restart from the seed').click();
  await button(page, 'Roll 1d6').click();
  await expect(status(page, 'Total')).toHaveText(total ?? '');
  await page.getByRole('region', { name: 'Dice' }).scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'dice');
  // Player 1 has the keyboard, and does not own this character.
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await tap(page, 'Enter', 'ArrowRight', 'ArrowRight');
  await expect(status(page, 'Cursor')).toHaveText('none');
});

test('keeps the simulation in full screen, with other graphics and on other pages', async ({
  page,
}, testInfo) => {
  await open(page);
  await choose(page, 'Human players', '2');
  await tap(page, 'Enter', 'ArrowLeft', 'ArrowDown', 'Enter', 'Enter');
  await button(page, 'Roll 1d6').click();
  const read = async () => ({
    position: await position(page, 1).textContent(),
    budget: await status(page, 'Remaining budget').textContent(),
    history: await page.getByRole('list', { name: 'Roll history' }).textContent(),
    device: await status(page, 'Player 1 input').textContent(),
    owner: await page.getByRole('combobox', { name: 'Character 2 is controlled by' }).inputValue(),
  });
  const before = await read();
  expect(before.device).toBe('Keyboard and mouse');
  expect(before.position).not.toBe('q 0, r 0');

  await button(page, 'Toggle fullscreen').click();
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement))
    .toBe(true);
  expect(await read()).toEqual(before);
  await button(page, 'Toggle fullscreen').click();

  await page.getByRole('link', { name: 'Diagnostics and display settings' }).click();
  await page.getByRole('combobox', { name: 'Graphics quality' }).selectOption('high');
  await page.getByRole('link', { name: 'Board Sandbox' }).click();
  await expect(status(page, 'Graphics quality')).toHaveText('high');
  await expect(status(page, '3D models')).toHaveText('4 instances of 2 models', {
    timeout: 15_000,
  });
  expect(await read()).toEqual(before);
  await capture(page, testInfo, 'kept');
});
