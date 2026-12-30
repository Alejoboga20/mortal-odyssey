import {
  PROVISIONAL_D20_OUTCOME_POLICY,
  type ContentMetadata,
  type EffectsConditionPolicy,
  type FatigueRules,
  type RecoveryProcedure,
} from '@mortal-odyssey/game-core';

/**
 * PROVISIONAL. The Game Design Document confirms that a character at 0 health in combat is downed,
 * can be rescued for a limited time, and is incapacitated afterwards. Everything else is open.
 */
export const CONDITION_POLICY: EffectsConditionPolicy = {
  // Open: whether 0 health while exploring is the same.
  zeroHealth: { exploration: 'downed', combat: 'downed' },
  rescueRounds: { exploration: 3, combat: 3 },
  afterCombat: 'incapacitated',
  healingRevives: ['downed'],
};

/** PROVISIONAL: every number. Nothing makes anyone tired yet. */
export const FATIGUE_RULES: FatigueRules = {
  maximum: 10,
  stages: [
    { from: 5, modifiers: [{ target: { type: 'statistic', id: 'movementModifier' }, value: -1 }] },
    {
      from: 8,
      modifiers: [
        { target: { type: 'statistic', id: 'movementModifier' }, value: -2 },
        { target: { type: 'attribute', id: 'CON' }, value: -2 },
      ],
    },
  ],
};

const PLACEHOLDER: ContentMetadata = {
  balance: 'provisional',
  notes: 'Costs, difficulty, results and intervals: placeholders. GDD sections 10 and 12.',
};

const ALL_CATEGORIES = ['status', 'curse', 'injury', 'disease'] as const;

/**
 * One example for each context. PROVISIONAL: all numbers. The facilities are names of this content:
 * whoever coordinates says which of them a building or a camp provides.
 */
export const RECOVERY_PROCEDURES: readonly RecoveryProcedure[] = [
  {
    // GDD: anyone may attempt it, with advantages for physicians. They also have the skill.
    id: 'stabilize',
    name: 'Stabilize',
    patients: ['downed'],
    performer: 'other',
    professionIds: null,
    facilityId: null,
    actionPoints: 1,
    cost: null,
    everyRounds: null,
    check: {
      skillId: 'medicine',
      difficulty: 10,
      policy: PROVISIONAL_D20_OUTCOME_POLICY,
      professionModifiers: { physician: 2 },
    },
    results: {
      'critical-failure': {},
      failure: {},
      'partial-success': { condition: 'stabilized' },
      success: { condition: 'stabilized' },
      'critical-success': { condition: 'able', health: 1 },
    },
    metadata: PLACEHOLDER,
  },
  {
    id: 'treat',
    name: 'Treat',
    patients: ['able', 'stabilized'],
    performer: 'anyone',
    professionIds: null,
    facilityId: null,
    actionPoints: 1,
    cost: { source: 'inventory', items: [{ kind: 'stack', itemId: 'herbs', quantity: 1 }] },
    everyRounds: null,
    check: {
      skillId: 'medicine',
      difficulty: 12,
      policy: PROVISIONAL_D20_OUTCOME_POLICY,
      professionModifiers: { physician: 2 },
    },
    results: {
      'critical-failure': {},
      failure: {},
      'partial-success': {},
      success: { treats: { categories: ALL_CATEGORIES, scope: 'chosen', care: 1 } },
      'critical-success': {
        health: 2,
        treats: { categories: ALL_CATEGORIES, scope: 'chosen', care: 1 },
      },
    },
    metadata: PLACEHOLDER,
  },
  {
    id: 'rest',
    name: 'Rest',
    patients: ['able'],
    performer: 'self',
    professionIds: null,
    facilityId: null,
    actionPoints: 2,
    cost: null,
    everyRounds: 1,
    check: null,
    results: { success: { fatigue: -1 } },
    metadata: PLACEHOLDER,
  },
  {
    id: 'camp-rest',
    name: 'Rest at a camp',
    patients: ['able', 'stabilized'],
    performer: 'facility',
    professionIds: null,
    facilityId: 'camp',
    actionPoints: 2,
    cost: null,
    everyRounds: 2,
    check: null,
    results: {
      success: {
        condition: 'able',
        health: 4,
        fatigue: -3,
        treats: { categories: ['injury', 'disease'], scope: 'all', rest: 1 },
      },
    },
    metadata: PLACEHOLDER,
  },
  {
    // GDD: whoever was not rescued in time can recover at the base, with a cost or an injury.
    id: 'settlement-recovery',
    name: 'Recover at the settlement',
    patients: ['able', 'downed', 'stabilized', 'incapacitated'],
    performer: 'facility',
    professionIds: null,
    facilityId: 'settlement',
    actionPoints: 2,
    cost: null,
    everyRounds: 2,
    check: null,
    results: {
      success: {
        condition: 'able',
        health: 6,
        fatigue: -5,
        treats: { categories: ['injury', 'disease'], scope: 'all', rest: 1 },
      },
    },
    metadata: PLACEHOLDER,
  },
  {
    id: 'clinic-treatment',
    name: 'Treatment at the medical center',
    patients: ['able', 'downed', 'stabilized', 'incapacitated'],
    performer: 'facility',
    professionIds: null,
    facilityId: 'medical-center',
    actionPoints: 2,
    cost: {
      source: 'storage',
      items: [{ kind: 'stack', itemId: 'herbs', quantity: 2 }],
    },
    everyRounds: null,
    check: null,
    results: {
      success: {
        condition: 'able',
        health: 10,
        treats: { categories: ['status', 'injury', 'disease'], scope: 'all', rest: 1, care: 1 },
      },
    },
    metadata: PLACEHOLDER,
  },
];
