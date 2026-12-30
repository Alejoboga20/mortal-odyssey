import type { DeityDefinition } from '@mortal-odyssey/game-core';

import { DIVINE_PLACEHOLDER } from './rules.js';

/** PROVISIONAL reference configuration: costs instead of modifiers. */
export const HEPHAESTUS: DeityDefinition = {
  id: 'hephaestus',
  name: 'Hephaestus',
  domain: 'Forge, creation',
  favorThresholds: [
    { favor: 25, modifiers: [{ target: { type: 'skill', id: 'fabrication' }, value: 1 }] },
    { favor: 50, modifiers: [{ target: { type: 'skill', id: 'engineering' }, value: 1 }] },
    { favor: 75, costChanges: [{ category: 'crafting', percent: 95 }] },
    { favor: 100, costChanges: [{ category: 'construction', percent: 95 }] },
  ],
  offerings: [
    {
      id: 'hephaestus-ingots',
      name: 'Ingots for the forge',
      places: ['temple', 'sanctuary'],
      actionCost: 1,
      cost: { items: [{ kind: 'stack', itemId: 'metal', quantity: 3 }] },
      favor: { check: null, result: 5 },
      limit: { uses: 1, everyRounds: 5 },
    },
  ],
  interventions: [
    {
      id: 'hephaestus-inspiration',
      name: 'Inspiration of the forge',
      places: [],
      actionCost: 1,
      cost: { items: [] },
      favorCost: 10,
      limit: null,
      target: { kind: 'self' },
      consequences: [{ kind: 'effect', definitionId: 'divine-hephaestus-inspiration', rounds: 2 }],
    },
  ],
  temple: {
    buildingDefinitionIds: ['temple-of-hephaestus'],
    blessing: {
      costChanges: [
        { category: 'crafting', percent: 90 },
        { category: 'construction', percent: 90 },
      ],
    },
  },
  wrath: {
    name: 'Cold forge',
    rounds: 5,
    whenRepeated: 'replace',
    consequences: [],
    costChanges: [
      { category: 'crafting', percent: 125 },
      { category: 'construction', percent: 125 },
    ],
  },
  appeasements: [
    {
      kind: 'offering',
      id: 'hephaestus-atonement',
      name: 'Rekindled forge',
      places: [],
      actionCost: 1,
      cost: {
        items: [
          { kind: 'stack', itemId: 'metal', quantity: 4 },
          { kind: 'stack', itemId: 'wood', quantity: 4 },
        ],
      },
      ends: { check: null, result: ['costs'] },
    },
  ],
  metadata: DIVINE_PLACEHOLDER,
};
