import {
  PROVISIONAL_D20_OUTCOME_POLICY,
  type CraftingQuality,
  type CraftingRecipe,
} from '@mortal-odyssey/game-core';

export const CRAFTING_QUALITIES: readonly CraftingQuality[] = [
  { id: 'basic', name: 'Basic' },
  { id: 'fine', name: 'Fine' },
];

/**
 * Reference recipes, not a catalog. PROVISIONAL: every number. Those of the sword are the example of
 * GDD section 11: a physician pays 5 wood and 3 metal, a soldier 4 and 3, an engineer 3 and 2, when
 * fractions are rounded up.
 */
export const CRAFTING_RECIPES: readonly CraftingRecipe[] = [
  {
    id: 'bronze-sword',
    name: 'Bronze sword',
    location: 'settlement',
    facilities: ['forge'],
    cost: {
      materials: [
        { itemId: 'wood', quantity: 5 },
        { itemId: 'metal', quantity: 3 },
      ],
    },
    work: { sessions: 1, actionPoints: 1, sessionsPerRound: null },
    skillId: 'fabrication',
    difficulty: 14,
    policy: PROVISIONAL_D20_OUTCOME_POLICY,
    affinities: [
      { professionId: 'engineer', materialPercent: 60 },
      { professionId: 'soldier', materialPercent: 80 },
    ],
    essential: false,
    outcomes: {
      'critical-success': {
        result: { kind: 'complete' },
        outputs: [
          {
            itemId: 'bronze-sword',
            quantity: 1,
            qualityId: 'fine',
            modifiers: [{ kind: 'skill', id: 'melee', amount: 1 }],
          },
        ],
      },
      success: {
        result: { kind: 'complete' },
        outputs: [{ itemId: 'bronze-sword', quantity: 1 }],
      },
      'partial-success': {
        result: { kind: 'complete' },
        outputs: [
          {
            itemId: 'bronze-sword',
            quantity: 1,
            qualityId: 'basic',
            modifiers: [{ kind: 'skill', id: 'melee', amount: -1 }],
          },
        ],
      },
      failure: { result: { kind: 'end', reattempt: true }, returnedPercent: 50 },
      'critical-failure': { result: { kind: 'end', reattempt: true } },
    },
    metadata: {
      balance: 'provisional',
      notes: 'Costs and difficulty: example of GDD section 11. Quality and losses: placeholder.',
    },
  },
  {
    id: 'bandages',
    name: 'Bandages',
    location: 'anywhere',
    facilities: [],
    cost: {
      materials: [
        { itemId: 'textiles', quantity: 2 },
        { itemId: 'herbs', quantity: 1 },
      ],
    },
    work: { sessions: 1, actionPoints: 1, sessionsPerRound: null },
    skillId: 'medicine',
    difficulty: 10,
    policy: PROVISIONAL_D20_OUTCOME_POLICY,
    essential: false,
    outcomes: {
      'critical-success': {
        result: { kind: 'complete' },
        outputs: [{ itemId: 'bandages', quantity: 3 }],
      },
      success: { result: { kind: 'complete' }, outputs: [{ itemId: 'bandages', quantity: 2 }] },
      'partial-success': {
        result: { kind: 'complete' },
        outputs: [{ itemId: 'bandages', quantity: 1 }],
      },
      failure: { result: { kind: 'end', reattempt: true }, returnedPercent: 50 },
      'critical-failure': { result: { kind: 'end', reattempt: true } },
    },
    metadata: { balance: 'provisional', notes: 'Placeholder.' },
  },
];
