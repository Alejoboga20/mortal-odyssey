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

/** Until the character in turn has enough movement points, ends turns. */
async function startTurn(page: Page, name: string, points: number) {
  const next = page.getByRole('button', { name: /^(Begin round|Start turn|End turn)$/ });
  for (let guard = 0; guard < 80; guard += 1) {
    const [label, turnOf, movement] = [
      await next.textContent(),
      await status(page, 'Turn of').textContent(),
      Number(await status(page, 'Movement points').textContent()),
    ];
    if (label === 'End turn' && turnOf === name && movement >= points) return;
    await next.click();
  }
  throw new Error(`${name} never had ${points} movement points`);
}

const events = (page: Page) => page.getByRole('list', { name: 'Session events' });

test('one player explores with the keyboard', async ({ page }, testInfo) => {
  await open(page);
  await expect(page.getByTestId(/^character-\d-position$/)).toHaveCount(4);
  await capture(page, testInfo, 'start');

  // Joins, and begins the round and the turn.
  await tap(page, 'Enter', 'Enter', 'Enter');
  const points = Number(await status(page, 'Movement points').textContent());
  expect(points).toBeGreaterThan(0);
  // Moves the cursor to the character and one tile to the south, and chooses that tile.
  await tap(page, 'ArrowDown', 'ArrowDown', 'Enter');
  await expect(status(page, 'Movement')).toHaveText('within the points');
  const destination = await status(page, 'Destination').textContent();
  const cost = Number(await status(page, 'Path cost').textContent());
  await zoomIn(page);
  await capture(page, testInfo, 'path');

  await tap(page, 'Enter');
  await expect(position(page, 1)).toHaveText(destination ?? '');
  await expect(status(page, 'Movement points')).toHaveText(String(points - cost));
  await expect(status(page, 'Destination')).toHaveText('none');

  // Escape and Enter end the turn.
  await tap(page, 'Escape', 'Enter');
  await expect(status(page, 'Turn of')).toHaveText('Physician');
  await expect(status(page, 'Active character')).toHaveText('Physician, controlled by Player 1');
});

test('explores, gathers, stores, repairs the bridge and crosses it', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await open(page);
  // Joins. The cursor appears on the character when a direction is pressed.
  await tap(page, 'Enter');
  await startTurn(page, 'Engineer', 2);
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await button(page, 'Equip Diagnostic toolkit').click();
  await expect(status(page, 'Modifiers')).toHaveText('equipment: engineering +2');

  // To the wood pile, north-west of the settlement.
  await goTo(page, 'Engineer', { q: -1, r: -1 });
  await button(page, 'Collect what fits').click();
  await expect(status(page, 'Carried resources')).toContainText('Wood 20/20');
  await expect(status(page, 'On this tile')).toContainText('11 Wood');
  await capture(page, testInfo, 'collected');

  // The bridge needs wood too, so only a part is stored.
  await goTo(page, 'Engineer', { q: -1, r: 0 });
  await choose(page, 'Amount', '5');
  await button(page, 'Deposit Wood').click();
  await expect(page.getByRole('list', { name: 'Stored items' })).toContainText('5 Wood');
  await page.getByRole('region', { name: 'Storage' }).scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'storage');

  await goTo(page, 'Engineer', { q: 0, r: 1 });
  const bridge = page.getByRole('article', { name: 'Damaged bridge' });
  await bridge.scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'chances');
  for (let attempt = 0; attempt < 12; attempt += 1) {
    if ((await bridge.textContent())?.includes('completed')) break;
    if ((await status(page, 'Action points').textContent()) === '0') {
      await button(page, 'End turn').click();
      await startTurn(page, 'Engineer', 1);
    }
    await bridge.getByRole('button').click();
    await expect(status(page, 'Last total')).toContainText('against 14');
    // Wood runs out after five attempts.
    if ((await page.getByRole('alert').count()) > 0) break;
  }
  await expect(bridge).toContainText('completed');
  await status(page, 'Last outcome').scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'check');

  await goTo(page, 'Engineer', { q: 1, r: 0 });
  await zoomIn(page);
  await page.waitForTimeout(700);
  await capture(page, testInfo, 'crossing');
  await button(page, 'Reset camera').click();
  await goTo(page, 'Engineer', { q: 2, r: 0 });

  await button(page, 'Replay the commands and compare').click();
  await expect(status(page, 'Replay')).toContainText('identical');
  await button(page, 'Save as text').click();
  await page.getByRole('region', { name: 'Session', exact: true }).scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'replay');
  await button(page, 'Reset board').click();
  await expect(position(page, 1)).toHaveText('q 0, r 0');
  await button(page, 'Load the text').click();
  await expect(position(page, 1)).toHaveText('q 2, r 0');
  await button(page, 'Hide panels').click();
  await capture(page, testInfo, 'exploration');
});

/** Walks over as many turns as the dice require, choosing tiles with the keyboard. */
async function goTo(page: Page, name: string, to: { q: number; r: number }) {
  const at = async () => {
    const text = (await position(page, 1).textContent()) ?? '';
    const [q = 0, r = 0] = [...text.matchAll(/-?\d+/g)].map(Number);
    return { q, r };
  };
  // Directions of the keyboard on the screen, with the camera as it begins. West and east change q;
  // the others change r and lean to one side.
  const cursor = async () => {
    const text = (await status(page, 'Cursor').textContent()) ?? '';
    const [q = 0, r = 0] = [...text.matchAll(/-?\d+/g)].map(Number);
    return { q, r };
  };
  await canvas(page).click({ position: { x: 5, y: 5 } });
  if ((await status(page, 'Cursor').textContent()) === 'none') await tap(page, 'ArrowRight');
  for (let guard = 0; guard < 20; guard += 1) {
    const now = await cursor();
    if (now.q === to.q && now.r === to.r) break;
    if (now.r !== to.r) await tap(page, now.r < to.r ? 'ArrowDown' : 'ArrowUp');
    else await tap(page, now.q < to.q ? 'ArrowRight' : 'ArrowLeft');
  }
  await tap(page, 'Enter');
  const cost = Number(await status(page, 'Path cost').textContent());
  if (Number(await status(page, 'Movement points').textContent()) < cost) {
    await button(page, 'End turn').click();
    await startTurn(page, name, cost);
    await goTo(page, name, to);
    return;
  }
  await button(page, 'Confirm movement').click();
  await expect.poll(at).toEqual(to);
}

test('the debug tools open the crossing, shorten sight and show the whole board', async ({
  page,
}, testInfo) => {
  await open(page);
  // Joins, and begins the round and the turn. The crossing is east of the character in the middle.
  await tap(page, 'Enter', 'Enter', 'Enter', 'ArrowRight', 'ArrowRight', 'Enter');
  await expect(status(page, 'Terrain')).toHaveText('water');
  await expect(status(page, 'Movement')).toHaveText('no known way there');
  await button(page, 'Open this tile').click();
  await expect(status(page, 'Movement')).toHaveText('within the points');
  await button(page, 'Confirm movement').click();
  await expect(position(page, 1)).toHaveText('q 1, r 0');
  await choose(page, 'Sight radius', '0');
  await page.getByRole('checkbox', { name: 'Whole board, without fog (debug)' }).click();
  await button(page, 'Reset camera').click();
  await capture(page, testInfo, 'whole-board');
  await button(page, 'Reset board').click();
  await expect(position(page, 1)).toHaveText('q 0, r 0');
});

test('four players control one character each', async ({ page }, testInfo) => {
  await open(page);
  await choose(page, 'Human players', '4');
  await button(page, 'Philosopher').click();
  await expect(status(page, 'Active character')).toHaveText('Philosopher, controlled by Player 3');
  await button(page, 'Roll 1d6').click();
  const total = await status(page, 'Total').textContent();
  await button(page, 'Restart from the seed').click();
  await button(page, 'Roll 1d6').click();
  await expect(status(page, 'Total')).toHaveText(total ?? '');
  await page.getByRole('region', { name: 'Dice' }).scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'dice');
  // Player 1 has the keyboard, and does not control this character.
  await canvas(page).click({ position: { x: 5, y: 5 } });
  await tap(page, 'Enter', 'ArrowRight', 'ArrowRight');
  await expect(status(page, 'Cursor')).toHaveText('none');
  await expect(status(page, 'Round')).toHaveText('0');
});

test('keeps the session in full screen, with other graphics and on other pages', async ({
  page,
}, testInfo) => {
  await open(page);
  await choose(page, 'Human players', '2');
  await tap(page, 'Enter', 'Enter', 'Enter', 'ArrowLeft', 'ArrowDown', 'Enter', 'Enter');
  await button(page, 'Roll 1d6').click();
  const read = async () => ({
    position: await position(page, 1).textContent(),
    points: await status(page, 'Movement points').textContent(),
    events: await events(page).textContent(),
    history: await page.getByRole('list', { name: 'Roll history' }).textContent(),
    device: await status(page, 'Player 1 input').textContent(),
    owner: await page.getByRole('combobox', { name: 'Physician is controlled by' }).inputValue(),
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
