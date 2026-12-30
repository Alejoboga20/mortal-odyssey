import type { CombatDefinitions } from '@mortal-odyssey/game-core';

import { COMBAT_ABILITIES, COMBAT_UNIVERSAL_ABILITY_IDS } from './abilities.js';
import {
  COMBAT_TERRAINS,
  DIAGNOSTIC_COMBAT_ARENAS,
  DIAGNOSTIC_COMBAT_ENEMIES,
} from './diagnostics.js';
import { COMBAT_EFFECTS } from './effects.js';
import { COMBAT_EQUIPMENT } from './equipment.js';

export { COMBAT_EFFECTS } from './effects.js';
export { PROVISIONAL_COMBAT_RULES } from './rules.js';

/** Pass it to `createCombatCatalog` of `game-core`, which validates it. PROVISIONAL: all numbers. */
export const COMBAT_DEFINITIONS: CombatDefinitions = {
  abilities: COMBAT_ABILITIES,
  universalAbilityIds: COMBAT_UNIVERSAL_ABILITY_IDS,
  equipment: COMBAT_EQUIPMENT,
  // The other techniques in `TECHNIQUES` do nothing in combat yet.
  techniques: [
    'hoplite-formation',
    'existential-crisis',
    'improvised-defense',
    'divine-judgment',
    'man-overboard',
  ].map((id) => ({ techniqueId: id, abilityId: id })),
  enemies: DIAGNOSTIC_COMBAT_ENEMIES,
  terrains: COMBAT_TERRAINS,
  arenas: DIAGNOSTIC_COMBAT_ARENAS,
  // Shared states instead of pairs of professions: section 09 of the Game Design Document.
  interactions: [
    {
      id: 'fire-on-flammable',
      effectId: COMBAT_EFFECTS.flammable,
      on: 'target',
      damageType: 'fire',
      damagePercent: 150,
      consumesEffect: true,
      effectsOnTarget: [
        { definitionId: COMBAT_EFFECTS.burning, duration: { clock: 'combat', rounds: 2 } },
      ],
    },
  ],
};
