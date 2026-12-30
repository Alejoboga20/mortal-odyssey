import { PROVISIONAL_D20_OUTCOME_POLICY, type DeityDefinition } from '@mortal-odyssey/game-core';

import { DIVINE_PLACEHOLDER } from './rules.js';

/** PROVISIONAL reference configuration: his wrath strengthens enemies and leaves characters alone. */
export const ARES: DeityDefinition = {
  id: 'ares',
  name: 'Ares',
  domain: 'War, strength',
  favorThresholds: [
    { favor: 25, modifiers: [{ target: { type: 'skill', id: 'melee' }, value: 1 }] },
    { favor: 50, modifiers: [{ target: { type: 'skill', id: 'athletics' }, value: 1 }] },
    { favor: 75, modifiers: [{ target: { type: 'skill', id: 'melee' }, value: 1 }] },
    { favor: 100, modifiers: [{ target: { type: 'attribute', id: 'STR' }, value: 1 }] },
  ],
  offerings: [
    {
      id: 'ares-spoils',
      name: 'Spoils of war',
      places: ['temple', 'sanctuary'],
      actionCost: 1,
      cost: { items: [{ kind: 'stack', itemId: 'metal', quantity: 3 }] },
      favor: { check: null, result: 5 },
      limit: { uses: 1, everyRounds: 5 },
    },
  ],
  interventions: [
    {
      id: 'ares-fury',
      name: 'Battle fury',
      places: [],
      actionCost: 1,
      cost: { items: [] },
      favorCost: 10,
      limit: null,
      target: { kind: 'self' },
      consequences: [{ kind: 'effect', definitionId: 'divine-ares-fury', rounds: 2 }],
    },
  ],
  temple: {
    buildingDefinitionIds: ['temple-of-ares'],
    // Physical damage has no target among the modifiers yet, so this is skill in combat.
    blessing: { modifiers: [{ target: { type: 'skill', id: 'melee' }, value: 1 }] },
  },
  wrath: {
    name: 'Favor for the enemy',
    rounds: 5,
    whenRepeated: 'replace',
    consequences: [],
    enemyEffectIds: ['divine-ares-enemy-fury'],
  },
  appeasements: [
    {
      kind: 'offering',
      id: 'ares-atonement',
      name: 'Arms laid down',
      places: [],
      actionCost: 1,
      cost: { items: [{ kind: 'stack', itemId: 'metal', quantity: 6 }] },
      ends: {
        check: { skillId: 'religion', difficulty: 12, policy: PROVISIONAL_D20_OUTCOME_POLICY },
        results: { success: ['effects'], 'critical-success': ['effects'] },
      },
    },
  ],
  presentation: { templeAssetId: 'building-temple-ares' },
  metadata: DIVINE_PLACEHOLDER,
};
