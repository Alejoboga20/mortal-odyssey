import type { Locator, Page } from '@playwright/test';

import { expect, test } from '../fixtures.js';
import { hold, press, simulateControllers, type ButtonName } from './controllers.js';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const focused = (page: Page) => page.locator('[data-focused]');
const presses = (page: Page) => page.getByRole('list', { name: 'Accepted presses' });

async function open(page: Page, section = 'Foundations') {
  await page.goto('/ui-foundation');
  await expect(page.getByRole('tab', { name: 'Foundations' })).toHaveAttribute('data-focused');
  if (section !== 'Foundations') await page.getByRole('tab', { name: section }).click();
  await expect(page.getByRole('tab', { name: section })).toHaveAttribute('aria-selected', 'true');
}

/** Presses a direction until the element has the focus. */
async function goTo(page: Page, target: Locator, direction: ButtonName, pad = 0) {
  for (let guard = 0; guard < 25; guard += 1) {
    if ((await target.getAttribute('data-focused')) !== null) return;
    await press(page, pad, direction);
  }
  throw new Error('The focus never got there');
}

test('a simulated controller alone gets through windows and back', async ({ page }) => {
  await simulateControllers(page, 1);
  await open(page);
  await press(page, 0, 'rb');
  await expect(page.getByRole('tab', { name: 'Controls' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // Down into the panels, and to the right by position, not by the order of the document.
  await goTo(page, button(page, 'Entry 1'), 'down');
  await press(page, 0, 'right');
  await expect(focused(page)).toHaveText(/Open a window|Show a notification/);
  await goTo(page, button(page, 'Open a window'), 'up');

  // The press that opens the window does not press anything in it, even while it is held.
  await hold(page, 0, 'a');
  const window = page.getByRole('dialog', { name: 'A window' });
  await expect(window).toBeVisible();
  await page.waitForTimeout(600);
  await expect(window).toBeVisible();
  await hold(page, 0, 'a', false);
  await expect(button(page, 'Close')).toHaveAttribute('data-focused');

  // Nothing leaves the window.
  await press(page, 0, 'up', 'left', 'left', 'down', 'rb');
  await expect(focused(page)).toHaveText('Ask something else');
  await expect(page.getByRole('tab', { name: 'Controls', includeHidden: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // One above the other: each press of B closes one.
  await press(page, 0, 'a');
  const question = page.getByRole('alertdialog');
  await expect(question).toBeVisible();
  await hold(page, 0, 'b');
  await expect(question).toHaveCount(0);
  await page.waitForTimeout(600);
  await expect(window).toBeVisible();
  await hold(page, 0, 'b', false);
  await expect(focused(page)).toHaveText('Ask something else');
  await press(page, 0, 'b');
  await expect(window).toHaveCount(0);
  await expect(button(page, 'Open a window')).toHaveAttribute('data-focused');
});

test('a destructive question starts on the safe answer and answers once', async ({ page }) => {
  await simulateControllers(page, 1);
  await open(page, 'Controls');
  await press(page, 0, 'down', 'left');
  await goTo(page, button(page, 'Destructive'), 'down');
  await press(page, 0, 'a');
  await expect(button(page, 'Cancel')).toHaveAttribute('data-focused');
  await press(page, 0, 'right', 'a', 'a', 'a');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByText('Pretended to discard it')).toHaveCount(1);
});

test('a list keeps the focus while it changes and scrolls', async ({ page }) => {
  await simulateControllers(page, 1);
  await open(page, 'Controls');
  await goTo(page, button(page, 'Entry 1'), 'down');
  // Held, it repeats.
  await hold(page, 0, 'down');
  await expect(button(page, 'Restore the entries')).toHaveAttribute('data-focused');
  await hold(page, 0, 'down', false);
  await goTo(page, button(page, 'Entry 9'), 'up');
  await expect(button(page, 'Entry 9')).toBeInViewport({ ratio: 1 });

  await goTo(page, button(page, 'Entry 8'), 'up');
  await press(page, 0, 'a');
  await expect(button(page, 'Entry 8')).toHaveCount(0);
  await expect(focused(page)).toHaveText(/Entry (7|9)/);
});

test('the keyboard does the same, once per key', async ({ page }) => {
  await open(page);
  await page.keyboard.press('e');
  await expect(page.getByRole('tab', { name: 'Controls' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const counter = button(page, /Pressed \d+ times/);
  // Arrows and WASD both move.
  for (const key of ['ArrowDown', 'a', 'ArrowUp', 'w']) {
    if (await counter.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press(key, { delay: 40 });
  }
  await expect(counter).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(counter).toHaveText('Pressed 1 times');
  // The operating system repeats a held key.
  await page.keyboard.down('Enter');
  for (let repeat = 0; repeat < 5; repeat += 1) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(counter).toHaveText('Pressed 2 times');
  // The hints show keys now.
  await expect(page.getByRole('img', { name: 'Enter key' })).toBeVisible();

  await button(page, 'Open a window').click();
  await expect(button(page, 'Close')).toBeFocused();
  for (let step = 0; step < 5; step += 1) {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, 'Open a window')).toBeFocused();
});

test('only the owner of a turn acts, and everyone votes for themselves', async ({ page }) => {
  await simulateControllers(page, 3);
  await open(page, 'Players');
  for (const pad of [0, 1, 2]) await press(page, pad, 'a');
  await expect(button(page, /P3 Carla/)).toContainText('Simulated controller');

  // Player 1 gives the turn to player 2.
  const owner = page.getByRole('spinbutton', { name: 'Whose turn' });
  await owner.click();
  await expect(owner).toHaveAttribute('aria-valuetext', 'P2 Bruno');
  await button(page, 'Begin the turn').click();
  const actions = page.getByRole('group', { name: 'Actions in turn' });
  await expect(actions.locator('[data-focused]')).toHaveText('Move');
  await press(page, 0, 'right');
  await press(page, 2, 'right');
  await expect(actions.locator('[data-focused]')).toHaveText('Move');
  await press(page, 1, 'right', 'a');
  await expect(presses(page)).toHaveText('P2: Attack');
  // Neither does the mouse, which has no seat.
  await actions.getByRole('button', { name: 'Defend' }).click();
  await expect(presses(page)).toHaveText('P2: Attack');
  await press(page, 1, 'b');

  await page.getByRole('spinbutton', { name: 'Human players' }).click();
  await page.getByRole('spinbutton', { name: 'Proposal' }).click();
  await button(page, 'Propose it as P1').click();
  const vote = page.getByRole('status', { name: 'Vote' });
  await expect(vote).toHaveText('0 of 3 approvals. Every player must agree.');
  // The safe answer has the focus of all three.
  await expect(button(page, 'Reject').getByText(/^P\d$/)).toHaveCount(3);
  await press(page, 1, 'right', 'a', 'a');
  await expect(vote).toContainText('1 of 3');
  await press(page, 2, 'a');
  const votes = page.getByRole('list', { name: 'Votes' }).getByRole('listitem');
  await expect(votes).toHaveText([/P1.*Deciding/, /P2.*Approves/, /P3.*Rejects/]);
  // Only the proposer may withdraw it.
  await press(page, 1, 'b');
  await expect(vote).toBeVisible();
  await press(page, 0, 'b');
  await expect(vote).toHaveCount(0);
});

for (const { width, height, scale } of [
  { width: 1280, height: 720, scale: 1 },
  { width: 1920, height: 1080, scale: 1.5 },
  { width: 1920, height: 1080, scale: 2 },
  { width: 3840, height: 2160, scale: 1 },
]) {
  test(`everything stays reachable at ${width} × ${height}, scale ${scale}`, async ({
    page,
  }, testInfo) => {
    await simulateControllers(page, 1);
    await page.setViewportSize({ width, height });
    await page.addInitScript((uiScale) => {
      const state = { quality: 'medium', renderScale: 1, uiScale };
      localStorage.setItem('mortal-odyssey.display', JSON.stringify({ state, version: 1 }));
    }, scale);
    await open(page);
    for (const name of ['Controls', 'Party', 'Inventory', 'Story', 'Settlement', 'Players']) {
      await press(page, 0, 'rb');
      await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
      for (const direction of ['down', 'down', 'right', 'down', 'left'] as const) {
        await press(page, 0, direction);
        await expect(focused(page)).toBeInViewport({ ratio: 0.9 });
      }
      // Nothing is cut off at the side.
      const overflow = await page
        .getByRole('main')
        .evaluate((main) => main.scrollWidth - main.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: testInfo.outputPath(`${name.toLowerCase()}.png`) });
    }
  });
}

test('reduced motion and the interface scale apply at once', async ({ page }) => {
  await simulateControllers(page, 1);
  await open(page, 'Settings');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-motion', 'full');
  await page.getByRole('spinbutton', { name: 'Motion' }).click();
  await expect(html).toHaveAttribute('data-motion', 'reduced');
  const scale = page.getByRole('spinbutton', { name: 'Interface scale' });
  const before = await scale.boundingBox();
  // Left and right change a setting, so the way to the other column starts at a button.
  await goTo(page, button(page, 'Reset all settings'), 'down');
  await press(page, 0, 'left');
  await goTo(page, scale, 'up');
  await press(page, 0, 'right');
  await expect(scale).toHaveAttribute('aria-valuetext', '125%');
  expect((await scale.boundingBox())?.height).toBeGreaterThan((before?.height ?? 0) * 1.2);

  // Without motion, a roll is complete at once.
  await page.getByRole('tab', { name: 'Story' }).click();
  await button(page, 'Show the roll').click();
  await expect(page.getByRole('group', { name: 'Roll' })).toHaveAttribute(
    'data-phase',
    'completed',
  );
});

test('uses its own fonts and no other host', async ({ page, baseURL }) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    const isLocal = request.url().startsWith(baseURL ?? '') || !request.url().startsWith('http');
    if (!isLocal) foreign.push(request.url());
  });
  await open(page);
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter(({ status }) => status === 'loaded')
      .map((font) => font.family);
  });
  expect(loaded.join()).toContain('Cinzel Variable');
  expect(loaded.join()).toContain('Inter Variable');
  expect(foreign).toEqual([]);
});
