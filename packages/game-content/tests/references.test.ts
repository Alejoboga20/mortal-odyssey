import { combatEffectIds, createCombatCatalog } from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import {
  COMBAT_DEFINITIONS,
  CONSTRUCTION_DEFINITIONS,
  EFFECTS_DEFINITIONS,
  ITEMS,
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
