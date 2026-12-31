import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures.js';

/** One campaign with every gameplay system, played with the panels and rendered on the CPU. */

const status = (page: Page, name: string) => page.getByRole('status', { name, exact: true });
const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const press = (page: Page, name: string | RegExp) =>
  page
    .getByRole('button', { name, exact: typeof name === 'string' })
    .first()
    .click();
const reached = (page: Page, stage: string) =>
  expect(section(page, 'Stages').getByRole('status', { name: stage, exact: true })).toHaveText(
    'reached',
  );
const capture = async (page: Page, testInfo: TestInfo, name: string) => {
  // Figures walk, and fog clears.
  await page.waitForTimeout(3_000);
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
};
const alert = (page: Page) => page.getByRole('alert');

async function open(page: Page) {
  await page.goto('/gameplay-sandbox');
  await expect(status(page, '3D models')).toHaveText('ready', { timeout: 30_000 });
}

/** Until this character has an active turn. */
async function turnOf(page: Page, hero: string) {
  await section(page, 'Party').getByRole('button', { name: hero }).click();
  if (
    (await status(page, 'Turn of').textContent()) === hero &&
    (await status(page, 'Phase').textContent()) === 'Turn active'
  ) {
    return;
  }
  await press(page, `Pass until the next turn of ${hero}`);
  await expect(status(page, 'Turn of')).toHaveText(hero);
}

const choosePlan = async (page: Page, name: string) => {
  const plan = page.getByRole('combobox', { name: 'Plan', exact: true });
  await plan.selectOption({ label: name });
};

/** Both players agree. */
async function agree(page: Page, proposal: string) {
  await press(page, proposal);
  await expect(section(page, 'Collective approval')).toContainText('1 of 2');
  const other = section(page, 'Collective approval').getByRole('button', {
    name: /^Player \d approves$/,
  });
  await other.first().click();
  if (await section(page, 'Collective approval').getByText('1 of 2').isVisible()) {
    await other.last().click();
  }
  await expect(section(page, 'Collective approval')).toContainText('2 of 2');
}

async function build(page: Page, name: string, plan: string) {
  await choosePlan(page, plan);
  await agree(page, `Propose ${name}`);
  await press(page, `Start ${name}`);
  await expect(alert(page)).toHaveCount(0);
  const building = section(page, 'Construction').getByRole('button', { name: `Demolish ${name}` });
  for (let session = 0; session < 30 && !(await building.isVisible()); session += 1) {
    await press(page, 'Pass until the next turn of Daidala');
    await press(page, /^Work on /);
  }
  await expect(building).toBeVisible();
}

test('plays every system in one campaign', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  await open(page);
  await capture(page, testInfo, 'start');

  // Preparation: equipment, and the supplies go into the storage.
  await turnOf(page, 'Kleon');
  await press(page, 'Equip Bronze sword');
  await press(page, 'Equip Round shield');
  await expect(status(page, 'Equipment')).toHaveText('Bronze sword, Round shield');
  for (const hero of ['Kleon', 'Theano', 'Daidala', 'Iason']) {
    await turnOf(page, hero);
    if (await page.getByRole('button', { name: 'Collect supplies' }).isVisible()) {
      await press(page, 'Collect supplies');
    }
    await press(page, 'Deposit all resources');
  }
  await reached(page, 'Preparation');

  // A temple needs both players, however many characters each of them has.
  await turnOf(page, 'Daidala');
  await choosePlan(page, 'Temple of Zeus, acropolis');
  await press(page, 'Start Temple of Zeus');
  await expect(alert(page)).toContainText('Approval required');
  await build(page, 'Temple of Zeus', 'Temple of Zeus, acropolis');
  await expect(status(page, 'Temple')).toHaveText('Zeus');
  await section(page, 'Construction').scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'temple');
  await reached(page, 'Settlement');

  // Without the temple, the wrath of Zeus begins. The other god changes nothing about it.
  await press(page, 'Pass until the next turn of Daidala');
  await agree(page, 'Propose demolishing Temple of Zeus');
  await press(page, 'Demolish Temple of Zeus');
  await expect(status(page, 'Temple')).toHaveText('none');
  await expect(status(page, 'Wrath of Zeus')).toContainText('5 rounds');
  await expect(status(page, 'Effects')).toContainText('Storm winds');
  await reached(page, 'Gods');
  await capture(page, testInfo, 'wrath');

  // The main line needs a harbor, and then the level rises once.
  await build(page, 'Harbor', 'Harbor, shore');
  await expect(status(page, 'Party level')).toHaveText('2');
  await reached(page, 'Progression');

  // The same campaign again, from the save and from its commands.
  await press(page, 'Save');
  await press(page, 'Pass until the next turn of Daidala');
  await press(page, 'Restore');
  await expect(status(page, 'Check')).toHaveText('Restored: identical to the saved campaign');
  await reached(page, 'Restoration');
  await press(page, 'Replay and compare');
  await expect(status(page, 'Check')).toContainText('identical');
  await press(page, 'Repeat last command');
  await expect(alert(page)).toContainText('Stale command');
  await section(page, 'Campaign').scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'restored');
});

/** Clicks the middle of the board. Its tiles are found by their coordinates in the panel. */
async function clickTile(page: Page, wanted: string) {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('There is no canvas');
  const chosen = status(page, 'Chosen tile');
  for (let y = 0.12; y < 0.9; y += 0.045) {
    for (let x = 0.08; x < 0.95; x += 0.07) {
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
      if ((await chosen.textContent()) === wanted) return;
    }
  }
  throw new Error(`No tile ${wanted} on the screen`);
}

async function walk(page: Page, hero: string, ...way: string[]) {
  for (const tile of way) {
    await clickTile(page, tile);
    for (let turn = 0; turn < 10; turn += 1) {
      await turnOf(page, hero);
      await press(page, 'Move here');
      if ((await status(page, 'Position').textContent()) === tile) break;
      await press(page, `Pass until the next turn of ${hero}`);
    }
    await expect(status(page, 'Position')).toHaveText(tile);
  }
}

test('explores, makes a check, and fights an ambush', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  await open(page);
  await turnOf(page, 'Kleon');
  await press(page, 'Equip Bronze sword');
  await walk(page, 'Kleon', 'q 0, r 1');
  const inscription = page.getByRole('article', { name: 'The worn inscription' });
  await expect(inscription).toContainText('success');
  await inscription.scrollIntoViewIfNeeded();
  await capture(page, testInfo, 'encounter');
  await inscription.getByRole('button', { name: /^Read the inscription/ }).click();
  await expect(alert(page)).toHaveCount(0);
  await reached(page, 'Encounter with a check');

  await walk(page, 'Kleon', 'q -1, r 0', 'q -2, r 0');
  await page.getByRole('checkbox', { name: 'Daidala' }).check();
  await page.getByRole('checkbox', { name: 'Iason' }).check();
  const ambush = page.getByRole('article', { name: 'Shapes between the rocks' });
  await turnOf(page, 'Kleon');
  await ambush.getByRole('button', { name: /^Fight/ }).click();
  await expect(status(page, 'Mode')).toHaveText('Combat');
  await expect(status(page, 'Bandit 1')).toContainText('12/12');
  await turnOf(page, 'Kleon');
  await capture(page, testInfo, 'combat');

  await press(page, 'Hoplite Formation');
  await expect(alert(page)).toHaveCount(0);
  await expect(status(page, 'Action points')).toHaveText('0');

  // The sandbox can end the fight from outside, and the encounter goes on where it was.
  await press(page, 'Withdraw from combat');
  await expect(status(page, 'Mode')).toHaveText('Exploration');
  await expect(status(page, 'Position')).toHaveText('q -2, r 0');
  await reached(page, 'Combat');
  await reached(page, 'Consequences');
  await capture(page, testInfo, 'after-combat');
});
