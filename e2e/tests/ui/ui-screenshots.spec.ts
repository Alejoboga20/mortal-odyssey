import { expect, test } from '../fixtures.js';
import { press, simulateControllers } from './controllers.js';

/** Pictures of every section, for reviews and for the documentation. Look at them: nothing here does. */
const SECTIONS = [
  'Foundations',
  'Controls',
  'Party',
  'Inventory',
  'Story',
  'Settlement',
  'Players',
  'Settings',
];

for (const [index, section] of SECTIONS.entries()) {
  test(`picture of ${section}`, async ({ page }, testInfo) => {
    await simulateControllers(page, 1);
    await page.goto('/ui-foundation');
    await expect(page.getByRole('heading', { name: 'UI Foundation' })).toBeVisible();
    for (let step = 0; step < index; step += 1) await press(page, 0, 'rb');
    await expect(page.getByRole('tab', { name: section })).toHaveAttribute('aria-selected', 'true');
    await press(page, 0, 'down');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath(`${section.toLowerCase()}.png`) });
  });
}

test('picture of a window', async ({ page }, testInfo) => {
  await page.goto('/ui-foundation');
  await page.getByRole('tab', { name: 'Controls' }).click();
  await page.getByRole('button', { name: 'Destructive' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: testInfo.outputPath('window.png') });
});

test('picture of a finished roll', async ({ page }, testInfo) => {
  await page.goto('/ui-foundation');
  await page.getByRole('tab', { name: 'Story' }).click();
  await page.getByRole('button', { name: 'Show the roll' }).click();
  await expect(page.getByText('She laughs, which is worse')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('roll.png') });
});

test('pictures of players who choose at the same time', async ({ page }, testInfo) => {
  await simulateControllers(page, 3);
  await page.goto('/ui-foundation');
  await page.getByRole('tab', { name: 'Players' }).click();
  for (const pad of [0, 1, 2]) await press(page, pad, 'a');

  await page.getByRole('button', { name: 'Choose professions' }).click();
  await press(page, 0, 'right', 'a');
  await press(page, 1, 'down', 'right');
  await press(page, 2, 'down', 'right');
  await page.waitForTimeout(400);
  await page.screenshot({ path: testInfo.outputPath('simultaneous.png') });
  await press(page, 0, 'b');

  await page.getByRole('spinbutton', { name: 'Human players' }).click();
  await page.getByRole('spinbutton', { name: 'Proposal' }).click();
  await page.getByRole('button', { name: 'Propose it as P1' }).click();
  await press(page, 0, 'right', 'a');
  await press(page, 1, 'right');
  await page.waitForTimeout(400);
  await page.screenshot({ path: testInfo.outputPath('approval.png') });
});
