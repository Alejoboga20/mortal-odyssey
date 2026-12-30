import {
  BASIC_RESOURCES,
  createCharacterCatalog,
  createDivineCatalog,
  createItemCatalog,
  PROVISIONAL_EQUIPMENT_SLOTS,
} from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { CHARACTER_DEFINITIONS, DIVINE_DEFINITIONS, DIVINE_EFFECTS } from '../../src/index.js';

const catalog = createDivineCatalog(DIVINE_DEFINITIONS, {
  characters: createCharacterCatalog(CHARACTER_DEFINITIONS),
  items: createItemCatalog(BASIC_RESOURCES, PROVISIONAL_EQUIPMENT_SLOTS),
});

it('defines the approved pantheon', () => {
  expect([...catalog.deities.keys()].sort()).toEqual([
    'apollo',
    'ares',
    'artemis',
    'athena',
    'dionysus',
    'hades',
    'hephaestus',
    'hermes',
    'poseidon',
    'zeus',
  ]);
  expect(catalog.temples.size).toBe(10);
});

it('is plain data', () => {
  expect(JSON.parse(JSON.stringify(DIVINE_DEFINITIONS))).toEqual(DIVINE_DEFINITIONS);
  expect(JSON.parse(JSON.stringify(DIVINE_EFFECTS))).toEqual(DIVINE_EFFECTS);
});

it('describes exactly the effects that the gods ask for', () => {
  expect(DIVINE_EFFECTS.map(({ id }) => id).sort()).toEqual(
    [...catalog.effectDefinitionIds].sort(),
  );
});

it('uses only modifier targets that characters have', () => {
  const { skills } = createCharacterCatalog(CHARACTER_DEFINITIONS);
  const targets = DIVINE_EFFECTS.flatMap(({ modifiers = [] }) =>
    modifiers.map(({ target }) => target),
  );
  for (const target of targets)
    if (target.type === 'skill') expect(skills.has(target.id)).toBe(true);
});

it('marks all numbers as provisional', () => {
  for (const { metadata } of DIVINE_DEFINITIONS.deities) {
    expect(metadata?.balance).toBe('provisional');
  }
});

it('never punishes characters for the wrath of Ares', () => {
  const wrath = catalog.deities.get('ares')?.wrath;
  expect(wrath?.consequences).toEqual([]);
  expect(wrath?.enemyEffectIds).toHaveLength(1);
});
