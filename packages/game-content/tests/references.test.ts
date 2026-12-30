import { combatEffectIds, createCombatCatalog } from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import {
  COMBAT_DEFINITIONS,
  CONSTRUCTION_DEFINITIONS,
  DIVINE_DEFINITIONS,
  DIVINE_EFFECTS,
  EFFECTS_DEFINITIONS,
  ITEMS,
  REFERENCE_ENCOUNTER_CONTENT,
} from '../src/index.js';

/*
 * The systems do not know each other, so nothing else notices when the content of one names
 * something that the content of another does not have.
 */

const effectIds = EFFECTS_DEFINITIONS.effects.map(({ id }) => id);
const itemIds = ITEMS.map(({ id }) => id);

it('combat: names effects and items that exist', () => {
  expect(effectIds).toEqual(
    expect.arrayContaining([...combatEffectIds(createCombatCatalog(COMBAT_DEFINITIONS))]),
  );
  expect(itemIds).toEqual(
    expect.arrayContaining(COMBAT_DEFINITIONS.equipment.map(({ itemId }) => itemId)),
  );
});

it('combat: leaves modifiers to the effects, so that none counts twice', () => {
  const withModifiers = EFFECTS_DEFINITIONS.effects.flatMap(({ id, modifiers }) =>
    modifiers ? [id] : [],
  );
  for (const { effectId, attackModifier } of COMBAT_DEFINITIONS.interactions) {
    if (attackModifier !== undefined) expect(withModifiers).not.toContain(effectId);
  }
});

it('construction: makes items that exist', () => {
  const outputs = CONSTRUCTION_DEFINITIONS.recipes.flatMap(({ outcomes }) =>
    Object.values(outcomes).flatMap((outcome) => outcome.outputs ?? []),
  );
  expect(itemIds).toEqual(expect.arrayContaining(outputs.map(({ itemId }) => itemId)));
});

it('divine: its effects are part of the effects content, and its gods own every temple', () => {
  expect(effectIds).toEqual(expect.arrayContaining(DIVINE_EFFECTS.map(({ id }) => id)));
  const temples = CONSTRUCTION_DEFINITIONS.buildings.flatMap(({ id, category }) =>
    category === 'temple' ? [id] : [],
  );
  expect(temples.length).toBeGreaterThan(0);
  expect(DIVINE_DEFINITIONS.deities.flatMap(({ temple }) => temple.buildingDefinitionIds)).toEqual(
    expect.arrayContaining(temples),
  );
});

/** Every value of a kind, wherever it is nested: conditions and consequences are in many places. */
function findAll(data: unknown, matches: (value: Record<string, unknown>) => boolean): unknown[] {
  if (typeof data !== 'object' || data === null) return [];
  const nested = Object.values(data).flatMap((value) => findAll(value, matches));
  const value = data as Record<string, unknown>;
  return matches(value) ? [value, ...nested] : nested;
}

it('encounters: name buildings, effects, arenas and enemies that exist', () => {
  const idsOf = (...kinds: string[]) =>
    findAll(REFERENCE_ENCOUNTER_CONTENT, ({ kind }) => kinds.includes(String(kind))).map(
      (value) => (value as { definitionId: string }).definitionId,
    );
  const buildings = idsOf('building');
  expect(buildings.length).toBeGreaterThan(0);
  expect(CONSTRUCTION_DEFINITIONS.buildings.map(({ id }) => id)).toEqual(
    expect.arrayContaining(buildings),
  );
  expect(effectIds).toEqual(expect.arrayContaining(idsOf('apply-effect', 'remove-effect')));

  const combats = REFERENCE_ENCOUNTER_CONTENT.encounters.flatMap((each) => each.combats ?? []);
  expect(combats.length).toBeGreaterThan(0);
  expect(COMBAT_DEFINITIONS.arenas.map(({ id }) => id)).toEqual(
    expect.arrayContaining(combats.map(({ arenaId }) => arenaId)),
  );
  expect(COMBAT_DEFINITIONS.enemies.map(({ id }) => id)).toEqual(
    expect.arrayContaining(combats.flatMap(({ enemyDefinitionIds }) => enemyDefinitionIds)),
  );
});
