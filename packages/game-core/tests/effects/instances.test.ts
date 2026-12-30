import { describe, expect, it } from 'vitest';

import {
  applyEffectsRequest,
  characterStatistics,
  createEffectProvider,
  createEffectsModifierProvider,
  createEffectsRules,
  createEffectsState,
  parseIntegrationMessage,
  reactToEffectsEvent,
  type ApplyEffectRequest,
  type EffectDefinition,
  type EffectsContext,
  type EffectsDefinitions,
  type EffectsState,
  type RecoveryProcedure,
  type RemoveEffectsRequest,
} from '../../src/index.js';
import { applyEffect, combatEnded, removeEffects } from '../integration/fixtures.js';
import { createTestSession, RULES } from '../session/helpers.js';
import {
  A,
  atRound,
  clockAdvanced,
  COMBAT,
  DEFINITIONS,
  effect,
  EFFECTS_RULES,
  ENEMY,
  inCombat,
  procedure,
  request,
  sessionRules,
} from './helpers.js';

const session = createTestSession();
const world = (rounds: number) => ({ duration: { clock: 'world', rounds } }) as const;

const send = (
  state: EffectsState,
  message: ApplyEffectRequest | RemoveEffectsRequest,
  context?: EffectsContext,
  at = session,
) => applyEffectsRequest(state, at, message, EFFECTS_RULES, context);
const applied = (...requests: readonly ApplyEffectRequest[]): EffectsState =>
  requests.reduce((state, each) => send(state, each, inCombat()).state, createEffectsState());
const idsOf = ({ effects }: EffectsState) => effects.map(({ effectId }) => effectId);
const onA = (state: EffectsState) => createEffectProvider(state, EFFECTS_RULES)(A);

describe('definitions', () => {
  const withEffect = (definition: Partial<EffectDefinition>): Partial<EffectsDefinitions> => ({
    effects: [effect('x', definition)],
    procedures: [],
  });
  const withProcedure = (definition: Partial<RecoveryProcedure>): Partial<EffectsDefinitions> => ({
    procedures: [procedure('x', definition)],
  });
  const conditions = DEFINITIONS.conditions;

  it.each<[string, Partial<EffectsDefinitions>]>([
    ['a repeated identifier', { effects: [effect('x'), effect('x')], procedures: [] }],
    ['an identifier that is too long', { effects: [effect('x'.repeat(61))], procedures: [] }],
    ['no subject', withEffect({ subjects: [] })],
    ['no duration', withEffect({ durations: [] })],
    [
      'an unknown skill',
      withEffect({ modifiers: [{ target: { type: 'skill', id: 'no' }, value: 1 }] }),
    ],
    [
      'a modifier of nothing',
      withEffect({ modifiers: [{ target: { type: 'attribute', id: 'STR' }, value: 0 }] }),
    ],
    ['a source of others', withEffect({ source: 'equipment' as 'injury' })],
    ['a tick of nothing', withEffect({ tick: { amount: 0, at: 'round' } })],
    ['half a tick', withEffect({ tick: { amount: 0.5, at: 'round' } })],
    ['no stacks', withEffect({ stacking: { kind: 'stacks', maximum: 0, refresh: 'longest' } })],
    ['an unknown policy', withEffect({ stacking: { kind: 'most' } as never })],
    ['a treatment that needs nothing', withEffect({ treatment: { rest: 0, care: 0 } })],
    ['stages out of order', { fatigue: { maximum: 5, stages: [{ from: 3 }, { from: 3 }] } }],
    [
      '0 rounds to rescue',
      { conditions: { ...conditions, rescueRounds: { exploration: 0, combat: 1 } } },
    ],
    ['revival without health', withProcedure({ results: { success: { condition: 'able' } } })],
    ['stabilizing the able', withProcedure({ results: { success: { condition: 'stabilized' } } })],
    ['a missing result', withProcedure({ results: {} })],
    ['an extra result', withProcedure({ results: { success: {}, failure: {} } })],
    ['an unknown profession', withProcedure({ professionIds: ['king'] })],
    [
      'an unknown item',
      withProcedure({
        cost: { source: 'inventory', items: [{ kind: 'stack', itemId: 'gold', quantity: 1 }] },
      }),
    ],
    [
      'an unknown effect',
      withProcedure({ results: { success: { applies: [{ definitionId: 'no', rounds: 1 }] } } }),
    ],
    [
      'a duration that the effect does not allow',
      withProcedure({ results: { success: { applies: [{ definitionId: 'wound', rounds: 1 }] } } }),
    ],
    ['a facility without a name', withProcedure({ performer: 'facility' })],
  ])('rejects %s', (_, change) => {
    expect(() => createEffectsRules({ ...DEFINITIONS, ...change }, RULES)).toThrow(RangeError);
  });
});

describe('applying', () => {
  it('keeps what the request says, from now on', () => {
    const result = send(createEffectsState(), applyEffect, {}, atRound(session, 4));
    expect(result.state.effects).toEqual([
      {
        effectId: 'effect-1',
        sequence: 1,
        definitionId: 'test-weakened',
        subject: A,
        cause: applyEffect.cause,
        combatId: null,
        appliedAt: 4,
        duration: { clock: 'world', startedAt: 4, rounds: 2 },
        treated: { rest: 0, care: 0 },
      },
    ]);
    expect(result.events).toMatchObject([{ type: 'effect-applied' }]);
    expect(result.session.party).toBe(session.party);
    expect(result.requests).toEqual([]);
  });

  it('counts a repeated request once, even after the effect ended', () => {
    const once = applied(applyEffect);
    const again = send(once, applyEffect);
    expect(again.state).toBe(once);
    expect(again.events).toMatchObject([{ type: 'effect-ignored', reason: 'already-applied' }]);
    const removed = send(once, removeEffects).state;
    expect(send(removed, applyEffect).state).toBe(removed);
  });

  it.each<[string, Partial<ApplyEffectRequest>]>([
    ['another definition', { definitionId: 'rooted' }],
    ['another subject', { subject: { kind: 'character', characterId: 'b' } }],
    ['another cause', { cause: { system: 'divine', id: 'other' } }],
    ['another duration', { duration: null }],
  ])('rejects the same identifier for %s', (_, change) => {
    const once = applied(applyEffect);
    expect(() => send(once, { ...applyEffect, ...change })).toThrow('already used');
    const removed = send(once, removeEffects).state;
    expect(() => send(removed, { ...applyEffect, ...change })).toThrow('already used');
  });

  it.each<[string, ApplyEffectRequest, EffectsContext?]>([
    ['an unknown definition', request('e', 'unknown')],
    ['an unknown character', request('e', 'rooted', { subject: { ...A, characterId: 'z' } })],
    ['a subject that is not allowed', request('e', 'wrath', { subject: ENEMY }), inCombat()],
    ['a duration that is not allowed', request('e', 'wrath', { duration: null })],
    [
      'the combat clock without a combat',
      request('e', 'rooted', { duration: { clock: 'combat', rounds: 1 } }),
    ],
    [
      'an enemy of another combat',
      request('e', 'rooted', { subject: ENEMY, duration: null }),
      inCombat(0, 'combat-2'),
    ],
  ])('throws for %s', (_, message, context) => {
    expect(() => send(createEffectsState(), message, context)).toThrow(RangeError);
  });

  it('asks the context about immunity, and remembers the answer', () => {
    const isImmune: EffectsContext['isImmune'] = (_, id) => id === 'poison';
    const immune = send(createEffectsState(), request('e', 'poison'), { isImmune });
    expect(immune.events).toMatchObject([{ type: 'effect-ignored', reason: 'immune' }]);
    expect(send(immune.state, request('e', 'poison')).state).toBe(immune.state);
    expect(idsOf(send(immune.state, request('f', 'rooted'), { isImmune }).state)).toEqual(['f']);
  });
});

describe('removing', () => {
  const other = { system: 'combat', id: 'other' } as const;
  const state = applied(
    request('1', 'rooted'),
    request('2', 'stunned', { cause: other }),
    request('3', 'rooted', { subject: ENEMY, cause: other, duration: null }),
  );
  it.each<[string, RemoveEffectsRequest['select'], string[]]>([
    ['effect', { by: 'effect', effectId: '2' }, ['1', '3']],
    ['cause', { by: 'cause', cause: other }, ['1']],
    ['definition', { by: 'definition', definitionId: 'rooted', subject: ENEMY }, ['1', '2']],
    ['nothing', { by: 'effect', effectId: '9' }, ['1', '2', '3']],
  ])('by %s', (_, select, left) => {
    const result = send(state, { ...removeEffects, select });
    expect(idsOf(result.state)).toEqual(left);
    expect(result.events).toHaveLength(3 - left.length);
  });

  it('leaves a protected effect to the system that caused it', () => {
    const wrath = applied(request('w', 'wrath'));
    const select = { by: 'effect', effectId: 'w' } as const;
    expect(send(wrath, { ...removeEffects, select, cause: other }).state).toBe(wrath);
    expect(idsOf(send(wrath, { ...removeEffects, select }).state)).toEqual([]);
  });
});

describe('stacking', () => {
  const next = (state: EffectsState, to: number) =>
    reactToEffectsEvent(state, atRound(session, to), clockAdvanced('world', to), EFFECTS_RULES)
      .state;

  it('unique: ignores another one until the first ends', () => {
    const first = applied(request('1', 'rooted', world(1)));
    const second = send(first, request('2', 'rooted', world(9)));
    expect(second.events).toMatchObject([{ reason: 'already-active' }]);
    const over = next(second.state, 1);
    expect(idsOf(over)).toEqual([]);
    expect(idsOf(send(over, request('3', 'rooted'), {}, atRound(session, 1)).state)).toEqual(['3']);
  });

  it('refresh, longest: counts once, and lasts as long as any', () => {
    let state = applied(
      request('1', 'test-burning', world(3)),
      request('2', 'test-burning', world(1)),
    );
    expect(onA(state).definitionIds).toEqual(['test-burning']);
    state = next(next(state, 1), 2);
    expect(idsOf(state)).toEqual(['1', '2']);
    expect(idsOf(next(state, 3))).toEqual([]);
  });

  it('refresh, latest: lasts as long as the newest', () => {
    const state = applied(request('1', 'latest', world(3)), request('2', 'latest', world(1)));
    expect(idsOf(next(state, 1))).toEqual([]);
  });

  it('undoing a refresh also undoes the time it gave', () => {
    let state = applied(
      request('1', 'test-burning', world(1)),
      request('2', 'test-burning', { duration: null, cause: { system: 'combat', id: 'oil' } }),
    );
    state = next(state, 1);
    expect(idsOf(state)).toEqual(['1', '2']);
    const select = { by: 'cause', cause: { system: 'combat', id: 'oil' } } as const;
    expect(send(state, { ...removeEffects, select }).events).toMatchObject([
      { type: 'effect-ended', reason: 'removed', effect: { effectId: '2' } },
      { type: 'effect-ended', reason: 'expired', effect: { effectId: '1' } },
    ]);
  });

  it('stacks: multiplies up to the maximum', () => {
    const defense = (count: number) =>
      onA(applied(...Array.from({ length: count }, (_, i) => request(`${i}`, 'poison')))).modifiers;
    expect([1, 2, 3].map((count) => defense(count).map(({ value }) => value))).toEqual([
      [-1],
      [-2],
      [-2],
    ]);
  });

  it('independent: each counts, and ends by itself', () => {
    const state = applied(
      request('1', 'test-weakened', world(1)),
      request('2', 'test-weakened', world(2)),
    );
    expect(onA(state).modifiers.map(({ value }) => value)).toEqual([-2, -2]);
    expect(idsOf(next(state, 1))).toEqual(['2']);
  });

  it('replace: one of a family, by rank', () => {
    const greater = send(
      applied(request('1', 'lesser-blessing')),
      request('2', 'greater-blessing'),
    );
    expect(greater.events).toMatchObject([
      { type: 'effect-ended', reason: 'replaced' },
      { type: 'effect-applied' },
    ]);
    const lesser = send(greater.state, request('3', 'lesser-blessing'));
    expect(lesser.events).toMatchObject([{ reason: 'outranked' }]);
    expect(idsOf(send(lesser.state, request('4', 'greater-blessing')).state)).toEqual(['4']);
  });
});

describe('projection', () => {
  it('tells who can act and move, for characters and enemies', () => {
    const state = applied(
      request('1', 'rooted'),
      request('2', 'stunned', { subject: ENEMY, duration: null }),
    );
    const provide = createEffectProvider(state, EFFECTS_RULES);
    expect(provide(A)).toEqual({
      condition: 'able',
      canAct: true,
      canMove: false,
      modifiers: [],
      definitionIds: ['rooted'],
    });
    expect(provide(ENEMY)).toMatchObject({ condition: 'able', canAct: false, canMove: true });
    const elsewhere = { ...ENEMY, combatId: 'combat-2' };
    expect(provide(elsewhere)).toMatchObject({ canAct: true, definitionIds: [] });
  });

  it('supplies modifiers that the session accepts, each once', () => {
    const longest = (n: number) => `${n}`.repeat(100);
    const state = applied(
      request(longest(1), 'test-weakened'),
      request(longest(2), 'test-weakened'),
      request('3', 'greater-blessing'),
    );
    const modifiers = createEffectsModifierProvider(state, EFFECTS_RULES)('a');
    expect(modifiers).toEqual(onA(state).modifiers);
    expect(modifiers.map(({ id }) => id)).toEqual([
      'effects:test-weakened:1:0',
      'effects:test-weakened:2:0',
      'effects:greater-blessing:3:0',
    ]);
    const defense = (rules = RULES) => characterStatistics(session, 'a', rules).defense;
    expect(defense(sessionRules(state))).toBe(defense() - 2);
  });

  it('keeps the source that the content names', () => {
    const state = applied(request('1', 'wound', { duration: null }));
    expect(onA(state).modifiers).toMatchObject([{ source: 'injury', value: -1 }]);
  });
});

describe('the end of a combat', () => {
  const combat = { clock: 'combat', rounds: 9 } as const;
  const state = [
    request('world', 'test-weakened'),
    request('permanent', 'wound', { duration: null }),
    request('tactical', 'rooted', { duration: combat }),
    request('enemy', 'poison', { subject: ENEMY, duration: null }),
    request('enemy-world', 'stunned', { subject: ENEMY }),
  ].reduce((current, each) => send(current, each, inCombat()).state, createEffectsState());
  const both = send(
    state,
    request('elsewhere', 'stunned', { duration: combat }),
    inCombat(0, 'combat-2'),
  ).state;
  const end = (current: EffectsState) =>
    reactToEffectsEvent(current, session, combatEnded, EFFECTS_RULES);

  it('ends what belongs to it, and nothing else, once', () => {
    const { state: after, events, requests } = end(both);
    expect(idsOf(after)).toEqual(['world', 'permanent', 'elsewhere']);
    expect(events).toHaveLength(3);
    expect(requests).toEqual([]);
    const again = end(after);
    expect(again.state).toBe(after);
    expect(again.events).toEqual([]);
  });

  it('accepts nothing more for that combat', () => {
    const { state: after } = end(both);
    const lateEvent = clockAdvanced('combat', 9, 0);
    const reaction = reactToEffectsEvent(after, session, lateEvent, EFFECTS_RULES, inCombat(9));
    expect(reaction.state).toBe(after);
    const late = request('late', 'poison', { subject: ENEMY, duration: null });
    expect(() => send(after, late, inCombat())).toThrow(`Combat "${COMBAT}" is over`);
    const tactical = request('late', 'rooted', { duration: combat });
    expect(() => send(after, tactical, inCombat())).toThrow('is over');
  });
});

it('works with messages that crossed a boundary', () => {
  const parsed = parseIntegrationMessage(JSON.parse(JSON.stringify(applyEffect)));
  expect(send(createEffectsState(), parsed as ApplyEffectRequest).state).toEqual(
    applied(applyEffect),
  );
});
