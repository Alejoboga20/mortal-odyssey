import { PROVISIONAL_D20_OUTCOME_POLICY, type DeityDefinition } from '@mortal-odyssey/game-core';

import { DIVINE_PLACEHOLDER } from './rules.js';

/** PROVISIONAL reference configuration: storms over the roads. */
export const ZEUS: DeityDefinition = {
  id: 'zeus',
  name: 'Zeus',
  domain: 'Power, authority, sky',
  favorThresholds: [
    { favor: 25, modifiers: [{ target: { type: 'skill', id: 'persuasion' }, value: 1 }] },
    { favor: 50, modifiers: [{ target: { type: 'statistic', id: 'defense' }, value: 1 }] },
    { favor: 75, modifiers: [{ target: { type: 'skill', id: 'persuasion' }, value: 1 }] },
    { favor: 100, modifiers: [{ target: { type: 'statistic', id: 'defense' }, value: 1 }] },
  ],
  offerings: [
    {
      id: 'zeus-tribute',
      name: 'Bronze tribute',
      places: ['temple', 'sanctuary'],
      actionCost: 1,
      cost: { items: [{ kind: 'stack', itemId: 'metal', quantity: 2 }], drachmas: 10 },
      favor: {
        check: { skillId: 'religion', difficulty: 10, policy: PROVISIONAL_D20_OUTCOME_POLICY },
        results: { 'partial-success': 3, success: 5, 'critical-success': 8 },
      },
      limit: { uses: 1, everyRounds: 5 },
    },
  ],
  interventions: [
    {
      id: 'zeus-aegis',
      name: 'Aegis',
      places: [],
      actionCost: 1,
      cost: { items: [] },
      favorCost: 10,
      limit: null,
      target: { kind: 'party' },
      consequences: [{ kind: 'effect', definitionId: 'divine-zeus-aegis', rounds: 2 }],
    },
    {
      id: 'zeus-fair-winds',
      name: 'Fair winds',
      places: [],
      actionCost: 1,
      cost: { items: [] },
      favorCost: 10,
      limit: null,
      target: { kind: 'self' },
      consequences: [
        {
          kind: 'traversal',
          effect: { kind: 'cost', amount: -1 },
          area: { kind: 'around', minimumDistance: 1, maximumDistance: 2, count: null },
          rounds: 1,
        },
      ],
    },
  ],
  temple: {
    buildingDefinitionIds: ['temple-of-zeus'],
    // Leadership. Divine resistance has no target among the modifiers yet.
    blessing: { modifiers: [{ target: { type: 'skill', id: 'persuasion' }, value: 1 }] },
  },
  wrath: {
    name: 'Divine storm',
    rounds: 5,
    whenRepeated: 'replace',
    consequences: [
      { kind: 'effect', definitionId: 'divine-zeus-storm-winds', rounds: 5 },
      {
        kind: 'traversal',
        effect: { kind: 'block' },
        area: { kind: 'around', minimumDistance: 2, maximumDistance: 4, count: 3 },
        rounds: 3,
      },
      {
        kind: 'traversal',
        effect: { kind: 'cost', amount: 1 },
        area: { kind: 'around', minimumDistance: 1, maximumDistance: 4, count: 6 },
        rounds: 5,
      },
    ],
  },
  appeasements: [
    {
      kind: 'offering',
      id: 'zeus-atonement',
      name: 'Atonement under the open sky',
      places: [],
      actionCost: 1,
      cost: { items: [{ kind: 'stack', itemId: 'metal', quantity: 4 }], drachmas: 20 },
      ends: {
        check: { skillId: 'religion', difficulty: 12, policy: PROVISIONAL_D20_OUTCOME_POLICY },
        results: {
          'partial-success': ['traversal'],
          success: ['effects', 'traversal'],
          'critical-success': ['effects', 'traversal'],
        },
      },
    },
  ],
  presentation: { templeAssetId: 'building-temple-zeus' },
  metadata: DIVINE_PLACEHOLDER,
};
