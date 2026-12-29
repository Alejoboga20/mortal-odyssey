import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures.js';

const status = (page: Page, name: string) => page.getByRole('status', { name, exact: true });
const canvas = (page: Page) => page.locator('canvas');
const toggle = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });

/** The rendered picture alone. Buttons over it change their look when used. */
async function picture(page: Page) {
  await page.waitForTimeout(500);
  return canvas(page).screenshot({ style: 'button { display: none !important }' });
}
const isSame = (a: Buffer, b: Buffer) => a.equals(b);

const choose = (page: Page, name: string, value: string) =>
  page.getByRole('combobox', { name, exact: true }).selectOption({ value });

async function open(page: Page, fixture = 'mixed') {
  await page.goto('/board-sandbox');
  await expect(status(page, 'Draw calls')).not.toHaveText('none', { timeout: 15_000 });
  if (fixture !== 'integration') await choose(page, 'Fixture', fixture);
}

async function center(page: Page) {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('There is no canvas');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * A key that is let go and pressed again between two animation frames looks held to the input
 * system. People are slower than that, but Playwright is not when software rendering is busy.
 */
async function tap(page: Page, key: string) {
  await page.keyboard.press(key);
  await page.waitForTimeout(200);
}

const capture = (page: Page, testInfo: TestInfo, name: string) =>
  page.screenshot({ path: testInfo.outputPath(`${name}.png`) });

test('draws every fixture on one canvas', async ({ page }, testInfo) => {
  await open(page);
  await toggle(page, 'Whole board, without fog (debug)').click();
  await canvas(page).evaluate((element) => {
    element.dataset['original'] = 'yes';
  });
  const pictures: Buffer[] = [];
  for (const [id, tiles] of [
    ['integration', '86'],
    ['mixed', '61'],
    ['irregular', '213'],
    ['terraces', '41'],
    ['stress', '1,027'],
  ] as const) {
    await choose(page, 'Fixture', id);
    await expect(status(page, 'Tiles')).toHaveText(tiles, { timeout: 15_000 });
    const next = await picture(page);
    expect(pictures.some((each) => isSame(each, next))).toBe(false);
    pictures.push(next);
    await capture(page, testInfo, id);
    console.log(
      `${id}: ${await status(page, 'Draw calls').textContent()} draw calls, ` +
        `${await status(page, 'Triangles').textContent()} triangles, ` +
        `${await status(page, 'Frames per second').textContent()} FPS on the CPU`,
    );
  }
  await expect(canvas(page)).toHaveCount(1);
  await expect(canvas(page)).toHaveAttribute('data-original', 'yes');
});

test('selects, inspects and deselects tiles with the mouse', async ({ page }, testInfo) => {
  await open(page);
  const { x, y } = await center(page);
  await page.mouse.click(x, y);
  await expect(status(page, 'Coordinates')).toHaveText('q 0, r 0');
  await expect(status(page, 'Terrain')).toHaveText('grass');
  await expect(status(page, 'Elevation')).toHaveText('0');
  await expect(status(page, 'Traversable')).toHaveText('yes');
  await expect(status(page, 'Movement cost')).toHaveText('1');
  await expect(status(page, 'Exploration status')).toHaveText('visible');
  await expect(status(page, 'Hovered')).toHaveText('q 0, r 0');
  await capture(page, testInfo, 'selection');

  // Beside the board.
  await page.mouse.click(x - 310, y - 330);
  await expect(status(page, 'Coordinates')).toHaveText('none');
  await expect(status(page, 'Hovered')).toHaveText('none');
});

test('pans, zooms, rotates and resets with the mouse', async ({ page }) => {
  await open(page);
  const { x, y } = await center(page);
  const framed = await picture(page);
  const reset = async () => {
    await page.getByRole('button', { name: 'Reset camera' }).click();
    await page.mouse.move(5, 5);
    await expect.poll(async () => isSame(await picture(page), framed)).toBe(true);
  };
  const drag = async (button: 'left' | 'right') => {
    await page.mouse.move(x, y);
    await page.mouse.down({ button });
    await page.mouse.move(x + 90, y + 40, { steps: 5 });
    await page.mouse.up({ button });
  };

  await drag('left');
  // The tile under the pointer came along, and the drag selected nothing.
  await expect(status(page, 'Hovered')).toHaveText('q 0, r 0');
  await expect(status(page, 'Coordinates')).toHaveText('none');
  await reset();

  await drag('right');
  await expect(status(page, 'Rotation')).not.toHaveText('0°');
  await expect(status(page, 'Tilt')).not.toHaveText('45°');
  await reset();
  await expect(status(page, 'Rotation')).toHaveText('0°');

  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -400);
  await expect(status(page, 'Zoom')).toHaveText('1.82×');
  await reset();
  await expect(status(page, 'Zoom')).toHaveText('1.00×');
});

test('every toggle changes the picture', async ({ page }, testInfo) => {
  await open(page);
  // Only whoever has movement points can reach anything.
  await page.getByRole('button', { name: 'Begin round' }).click();
  await page.getByRole('button', { name: 'Start turn' }).click();
  const { x, y } = await center(page);
  // A destination that is not the active character's own tile, so that there is a path.
  await page.mouse.click(x - 90, y);
  await page.mouse.move(5, 5);
  let previous = await picture(page);
  for (const name of [
    'Coordinate labels',
    'Selection, hover and cursor',
    'Movement costs',
    'Reachable tiles',
    'Known tiles without a way',
    'Path',
    'Boundary tiles',
    'Terrain decorations',
    'Whole board, without fog (debug)',
  ]) {
    await toggle(page, name).click();
    const next = await picture(page);
    expect(isSame(next, previous), name).toBe(false);
    previous = next;
    if (name === 'Coordinate labels') await capture(page, testInfo, 'coordinates');
  }
});

test('keyboard joins, moves the cursor and controls the camera', async ({ page }) => {
  await open(page);
  await expect(status(page, 'Active device')).toHaveText('none');
  await tap(page, 'Enter');
  await expect(status(page, 'Active device')).toHaveText('Keyboard and mouse');
  await expect(status(page, 'Active input slot')).toHaveText('Player 1');
  // Begins the round and the turn.
  await tap(page, 'Enter');
  await tap(page, 'Enter');
  await expect(status(page, 'Points')).toHaveText(/^[1-6] movement, 2 action$/);

  await tap(page, 'ArrowRight');
  await expect(status(page, 'Cursor')).toHaveText('q 0, r 0');
  await tap(page, 'ArrowRight');
  await expect(status(page, 'Cursor')).toHaveText('q 1, r 0');
  await tap(page, 'Enter');
  await expect(status(page, 'Coordinates')).toHaveText('q 1, r 0');
  await tap(page, 'KeyP');
  await expect(status(page, 'Active character')).toContainText('Physician');
  await tap(page, 'KeyP');
  await tap(page, 'KeyP');
  await tap(page, 'KeyP');
  await expect(status(page, 'Active character')).toContainText('Engineer');
  await tap(page, 'KeyE');
  await expect(status(page, 'Rotation')).toHaveText('60°');
  await tap(page, 'KeyM');
  await expect(status(page, 'Rotation')).toHaveText('0°');
  await tap(page, 'Escape');
  await expect(status(page, 'Coordinates')).toHaveText('none');

  // Clicking is not an action too, or the camera would zoom.
  const { x, y } = await center(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(status(page, 'Zoom')).toHaveText('1.00×');
});

test('follows the graphics settings, the window and full screen', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Graphics quality' }).selectOption('low');
  await page.getByRole('combobox', { name: 'Render scale' }).selectOption('50%');
  await open(page);
  await expect(status(page, 'Graphics quality')).toHaveText('low');
  // 20 rem on both sides.
  await expect(status(page, 'Rendering resolution')).toHaveText('320 × 360');
  await page.getByRole('button', { name: 'Hide panels' }).click();
  await expect
    .poll(() => canvas(page).evaluate((element: HTMLCanvasElement) => element.width))
    .toBe(640);

  // Before full screen, whose window cannot be resized.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByRole('button', { name: 'Toggle fullscreen' }).click();
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement))
    .toBe(true);
  await page.waitForTimeout(500);
  const { x, y } = await center(page);
  await page.mouse.click(x, y);
  await capture(page, testInfo, 'full-screen');
  await page.getByRole('button', { name: 'Show panels' }).click();
  await expect(status(page, 'Viewport')).toHaveText('1920 × 1080');
  await expect(status(page, 'Coordinates')).toHaveText('q 0, r 0');
});

test('can be left and opened again', async ({ page }) => {
  await open(page);
  for (let visit = 0; visit < 3; visit += 1) {
    await page.getByRole('link', { name: 'Controllers' }).click();
    await expect(status(page, 'Connected controllers')).toBeVisible();
    await expect(canvas(page)).toHaveCount(0);
    await page.goBack();
    await expect(status(page, 'Draw calls')).not.toHaveText('none', { timeout: 15_000 });
  }
  await expect(canvas(page)).toHaveCount(1);
});
