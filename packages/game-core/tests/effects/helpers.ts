import {
  applySessionRequest,
  BINARY_OUTCOME_POLICY,
  createEffectsModifierProvider,
  createEffectsRules,
  PROVISIONAL_D20_OUTCOME_POLICY,
  type ApplyEffectRequest,
  type EffectDefinition,
  type EffectsContext,
  type EffectsDefinitions,
  type EffectsRules,
  type EffectsState,
  type EffectsSuccess,
  type GameSession,
  type IntegrationRequest,
  type RecoveryProcedure,
  type SessionEvent,
  type SessionRules,
} from '../../src/index.js';
import { applyEffect, combatEnded } from '../integration/fixtures.js';
import { RULES } from '../session/helpers.js';

/* TEST FIXTURES with invented names and numbers, apart from the content of the game. */

const metadata = { balance: 'provisional' } as const;

export const effect = (
  id: string,
  definition: Partial<EffectDefinition> = {},
): EffectDefinition => ({
  id,
  name: id,
  category: 'status',
  subjects: ['character', 'enemy'],
  durations: ['world', 'combat', 'until-removed'],
  stacking: { kind: 'independent' },
  removal: 'anyone',
  source: 'status-effect',
  metadata,
  ...definition,
});

const DEFENSE = { type: 'statistic', id: 'defense' } as const;

export const procedure = (
  id: string,
  definition: Partial<RecoveryProcedure> = {},
): RecoveryProcedure => ({
  id,
  name: id,
  patients: ['able', 'downed', 'stabilized', 'incapacitated'],
  performer: 'anyone',
  professionIds: null,
  facilityId: null,
  actionPoints: 0,
  cost: null,
  everyRounds: null,
  check: null,
  results: { success: {} },
  metadata,
  ...definition,
});

export const DEFINITIONS: EffectsDefinitions = {
  effects: [
    // The definition that the fixtures of the contracts name.
    effect('test-weakened', { modifiers: [{ target: DEFENSE, value: -2 }] }),
    effect('test-burning', {
      stacking: { kind: 'refresh', refresh: 'longest' },
      tick: { amount: -2, at: 'round' },
    }),
    effect('latest', { stacking: { kind: 'refresh', refresh: 'latest' } }),
    effect('poison', {
      stacking: { kind: 'stacks', maximum: 2, refresh: 'longest' },
      modifiers: [{ target: DEFENSE, value: -1 }],
      tick: { amount: -1, at: 'round' },
      treatment: { rest: 0, care: 1 },
    }),
    effect('regeneration', { tick: { amount: 1, at: 'round' } }),
    effect('bleed-at-start', { tick: { amount: -1, at: 'turn-start' } }),
    effect('bleed-at-end', { tick: { amount: -1, at: 'turn-end' } }),
    effect('rooted', { stacking: { kind: 'unique' }, prevents: { movement: true } }),
    effect('stunned', { stacking: { kind: 'unique' }, prevents: { action: true } }),
    effect('lesser-blessing', { stacking: { kind: 'replace', family: 'blessing', rank: 1 } }),
    effect('greater-blessing', {
      category: 'blessing',
      stacking: { kind: 'replace', family: 'blessing', rank: 2 },
      modifiers: [{ target: DEFENSE, value: 2 }],
    }),
    effect('wrath', {
      category: 'curse',
      subjects: ['character'],
      durations: ['world'],
      removal: 'cause-system',
      source: 'divine-wrath',
    }),
    effect('wound', {
      category: 'injury',
      subjects: ['character'],
      durations: ['until-removed'],
      source: 'injury',
      modifiers: [{ target: { type: 'skill', id: 'smithing' }, value: -1 }],
      treatment: { rest: 2, care: 1 },
    }),
  ],
  procedures: [
    procedure('stabilize', {
      patients: ['downed'],
      performer: 'other',
      actionPoints: 1,
      check: { skillId: 'lore', difficulty: 11, policy: PROVISIONAL_D20_OUTCOME_POLICY },
      results: {
        'critical-failure': {},
        failure: {},
        'partial-success': { condition: 'stabilized' },
        success: { condition: 'stabilized' },
        'critical-success': { condition: 'able', health: 1 },
      },
    }),
    procedure('revive', {
      patients: ['downed', 'stabilized'],
      performer: 'other',
      results: {
        success: {
          condition: 'able',
          health: 3,
          applies: [{ definitionId: 'wound', rounds: null }],
        },
      },
    }),
    // Succeeds whatever is rolled, or never.
    ...[-100, 100].map((difficulty) =>
      procedure(difficulty < 0 ? 'treat' : 'treat-in-vain', {
        actionPoints: 1,
        cost: { source: 'inventory', items: [{ kind: 'stack', itemId: 'wood', quantity: 1 }] },
        check: {
          skillId: 'lore',
          difficulty,
          policy: BINARY_OUTCOME_POLICY,
          professionModifiers: { smith: 3 },
        },
        results: {
          failure: {},
          success: { treats: { categories: ['injury', 'status'], scope: 'chosen', care: 1 } },
        },
      }),
    ),
    procedure('for-scribes', { professionIds: ['scribe'] }),
    procedure('rest', {
      patients: ['able'],
      performer: 'self',
      actionPoints: 2,
      everyRounds: 2,
      results: {
        success: {
          fatigue: -2,
          treats: { categories: ['injury'], scope: 'all', rest: 1 },
        },
      },
    }),
    procedure('clinic', {
      performer: 'facility',
      facilityId: 'medical-center',
      cost: { source: 'storage', items: [{ kind: 'stack', itemId: 'herbs', quantity: 2 }] },
      results: {
        success: {
          condition: 'able',
          health: 5,
          treats: { categories: ['injury', 'status'], scope: 'all', rest: 2, care: 1 },
        },
      },
    }),
  ],
  conditions: {
    zeroHealth: { exploration: 'downed', combat: 'downed' },
    rescueRounds: { exploration: 3, combat: 2 },
    afterCombat: 'incapacitated',
    healingRevives: ['downed'],
  },
  fatigue: {
    maximum: 6,
    stages: [
      { from: 2, modifiers: [{ target: DEFENSE, value: -1 }] },
      {
        from: 5,
        modifiers: [{ target: DEFENSE, value: -3 }],
        prevents: { action: true },
      },
    ],
  },
};

export const EFFECTS_RULES = createEffectsRules(DEFINITIONS, RULES);

export const withConditions = (
  conditions: Partial<EffectsDefinitions['conditions']>,
): EffectsRules => ({
  ...EFFECTS_RULES,
  conditions: { ...EFFECTS_RULES.conditions, ...conditions },
});

export const A = { kind: 'character', characterId: 'a' } as const;
export const { combatId: COMBAT } = combatEnded;
export const ENEMY = { kind: 'enemy', combatId: COMBAT, participantId: 'enemy-1' } as const;

export const request = (
  effectId: string,
  definitionId: string,
  change: Partial<ApplyEffectRequest> = {},
): ApplyEffectRequest => ({ ...applyEffect, effectId, definitionId, ...change });

export const inCombat = (elapsedRounds = 0, combatId: string = COMBAT): EffectsContext => ({
  combat: { combatId, clock: { kind: 'combat', elapsedRounds } },
});

export const clockAdvanced = (clock: 'world' | 'combat', to: number, from = to - 1) =>
  ({ type: 'clock-advanced', clock, from, to, reason: 'round-completed' }) as const;

/** The session with its world clock at a round, between two rounds. */
export function atRound(session: GameSession, elapsedRounds: number): GameSession {
  if (session.turns.context !== 'exploration') throw new Error('Suspended');
  return {
    ...session,
    turns: { ...session.turns, clock: { kind: 'world', elapsedRounds } },
  };
}

export const amounts = (requests: readonly IntegrationRequest[]): number[] =>
  requests.map((each) => (each.type === 'change-health' ? each.amount : NaN));

/** As a coordinator supplies them: with the modifiers of the present state. */
export const sessionRules = (state: EffectsState, rules = EFFECTS_RULES): SessionRules => ({
  ...RULES,
  modifiersOf: createEffectsModifierProvider(state, rules),
});

/** Carries out the requests for the session, as a coordinator does. */
export function carryOut({ session, state, requests }: EffectsSuccess): {
  session: GameSession;
  events: SessionEvent[];
} {
  const events: SessionEvent[] = [];
  let current = session;
  for (const each of requests) {
    if (each.type !== 'change-health') throw new Error(`Unexpected ${each.type}`);
    const result = applySessionRequest(current, each, sessionRules(state));
    current = result.session;
    events.push(...result.events);
  }
  return { session: current, events };
}
