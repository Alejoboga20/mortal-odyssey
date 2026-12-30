import { describe, expect, it } from 'vitest';

import {
  applyEffectsRequest,
  applySessionRequest,
  calculateOutcomeProbabilities,
  changeFatigue,
  characterCondition,
  checkSpecification,
  createEffectProvider,
  createEffectsState,
  deserializeEffectsState,
  executeRecovery,
  parseIntegrationMessage,
  performRecovery,
  reactToEffectsEvent,
  serializeEffectsState,
  type EffectsRefusal,
  type EffectsState,
  type GameSession,
  type RecoveryAccess,
  type RecoveryCommand,
  type RecoveryTransition,
} from '../../src/index.js';
import { jsonCopy } from '../characters/helpers.js';
import { combatEnded } from '../integration/fixtures.js';
import { createTestSession, RULES, stack, startedSession } from '../session/helpers.js';
import {
  A,
  atRound,
  carryOut,
  clockAdvanced,
  EFFECTS_RULES,
  ENEMY,
  inCombat,
  request,
  sessionRules,
} from './helpers.js';

const HERE: RecoveryAccess = { inReach: true, facilities: ['medical-center'] };
const command = (procedureId: string, change: Partial<RecoveryCommand> = {}): RecoveryCommand => ({
  recoveryId: 'recovery-1',
  procedureId,
  performerId: 'a',
  patientId: 'b',
  ...change,
});
const perform = (
  state: EffectsState,
  session: GameSession,
  what: RecoveryCommand,
  access = HERE,
): RecoveryTransition =>
  performRecovery(state, session, what, access, EFFECTS_RULES, sessionRules(state));

function success(transition: RecoveryTransition) {
  if (!transition.ok) throw new Error(`Refused: ${transition.reason}`);
  return transition;
}
function refused(transition: RecoveryTransition): EffectsRefusal {
  if (transition.ok) throw new Error('Expected a refusal');
  return transition;
}

/** `b` has 0 health and is downed. */
function downed(context = {}) {
  const { session, events } = applySessionRequest(
    startedSession(),
    {
      type: 'change-health',
      subject: { kind: 'character', characterId: 'b' },
      amount: -99,
      cause: { system: 'encounters', id: 'trap' },
    },
    RULES,
  );
  const state = events.reduce(
    (current, event) => reactToEffectsEvent(current, session, event, EFFECTS_RULES, context).state,
    createEffectsState(),
  );
  return { session, state };
}
const wounded = (): EffectsState =>
  applyEffectsRequest(
    createEffectsState(),
    startedSession(),
    request('wound-1', 'wound', { duration: null }),
    EFFECTS_RULES,
  ).state;

describe('stabilizing', () => {
  const { session, state } = downed(inCombat());

  it('follows the outcome of the check, for every natural roll', () => {
    const outcomes = new Map<string, string>();
    let current = session;
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const result = success(perform(state, current, command('stabilize')));
      const event = result.events.find(({ type }) => type === 'recovery-performed');
      if (event?.type !== 'recovery-performed') throw new Error('No event');
      const { lost } = result.state.characters.b ?? {};
      outcomes.set(
        event.outcome ?? '',
        `${lost ? (lost.stabilized ? 'stabilized' : lost.condition) : 'able'} ${result.requests.length}`,
      );
      current = { ...session, random: result.session.random };
    }
    expect(Object.fromEntries(outcomes)).toEqual({
      'critical-failure': 'downed 0',
      failure: 'downed 0',
      'partial-success': 'stabilized 0',
      success: 'stabilized 0',
      'critical-success': 'able 1',
    });
  });

  it('stops the time, and lasts beyond the combat', () => {
    let current = session;
    let result = success(perform(state, current, command('stabilize')));
    while (!result.state.characters.b?.lost?.stabilized) {
      current = { ...session, random: result.session.random };
      result = success(perform(state, current, command('stabilize')));
    }
    const context = inCombat(9);
    const event = clockAdvanced('combat', 9, 0);
    const later = reactToEffectsEvent(result.state, session, event, EFFECTS_RULES, context).state;
    const after = reactToEffectsEvent(later, session, combatEnded, EFFECTS_RULES).state;
    expect(after.characters.b?.lost).toEqual({
      condition: 'downed',
      stabilized: true,
      rescue: null,
      combatId: null,
    });
    const again = perform(after, session, command('stabilize'));
    expect(refused(again).reason).toBe('patient-not-eligible');
    const revived = success(perform(after, session, command('revive')));
    expect(characterCondition(revived.state, 'b')).toBe('able');
  });

  it('revives with health from the session, and an injury', () => {
    const result = success(perform(state, session, command('revive')));
    expect(result.requests.map(parseIntegrationMessage)).toEqual(result.requests);
    expect(result.state.effects).toMatchObject([
      { effectId: 'recovery-1:0', definitionId: 'wound', cause: { system: 'effects' } },
    ]);
    const { session: healed, events } = carryOut(result);
    expect(events).toMatchObject([{ type: 'health-changed', from: 0, to: 3 }]);
    expect(healed.party.characters[1].currentHealth).toBe(3);
  });
});

describe('refusals', () => {
  const { session, state } = downed();
  const act = (
    procedureId: string,
    change: Partial<RecoveryCommand> = {},
    access: RecoveryAccess = HERE,
    from = state,
  ) => refused(perform(from, session, command(procedureId, change), access)).reason;

  it('name the reason, and leave everything alone', () => {
    expect(act('stabilize', { patientId: 'z' })).toBe('unknown-character');
    expect(act('stabilize', {}, { ...HERE, inReach: false })).toBe('not-in-reach');
    expect(act('clinic', { performerId: 'b' }, { ...HERE, facilities: [] })).toBe(
      'facility-not-available',
    );
    expect(act('rest')).toBe('wrong-performer');
    expect(act('stabilize', { performerId: 'b' })).toBe('wrong-performer');
    expect(act('treat', { performerId: 'b', patientId: 'a' })).toBe('performer-cannot-act');
    expect(act('for-scribes')).toBe('profession-not-eligible');
    expect(act('stabilize', { patientId: 'c' })).toBe('patient-not-eligible');
    expect(act('treat', { effectId: 'nothing' })).toBe('effect-not-treatable');
    // Nobody has stored herbs.
    expect(act('clinic', { performerId: 'b' })).toBe('inventory');
  });

  it('throw for what no player can cause', () => {
    expect(() => perform(state, session, command('magic'))).toThrow('Unknown procedure');
    const long = command('stabilize', { recoveryId: 'x'.repeat(91) });
    expect(() => perform(state, session, long)).toThrow('identifier');
  });
});

describe('a command while exploring', () => {
  const run = (session: GameSession, state: EffectsState, what: RecoveryCommand, revision = 0) =>
    executeRecovery(
      state,
      session,
      what,
      { playerId: 'ana', expectedRevision: session.revision + revision },
      HERE,
      EFFECTS_RULES,
      sessionRules(state),
    );
  const treatment = command('treat', { patientId: 'a', effectId: 'wound-1' });

  it('charges points and material, rolls, and counts once', () => {
    const session = startedSession();
    const state = wounded();
    const result = success(run(session, state, treatment));
    expect(result.events.map(({ type }) => type)).toEqual([
      'action-points-spent',
      'cost-paid',
      'check-resolved',
      'recovery-performed',
    ]);
    expect(result.session.revision).toBe(session.revision + 1);
    expect(result.state.effects[0]?.treated).toEqual({ rest: 0, care: 1 });
    // Its care is complete: only rest is missing.
    expect(refused(run(result.session, result.state, treatment)).reason).toBe(
      'effect-not-treatable',
    );
    expect(refused(run(session, state, treatment, 1)).reason).toBe('stale-command');
    const other = { ...treatment, performerId: 'c' };
    expect(refused(run(session, state, other)).reason).toBe('not-current-participant');
    // The same again gives the same.
    expect(run(session, state, treatment)).toEqual(result);
  });

  it('changes nothing when a check fails, except the price', () => {
    const result = success(
      run(startedSession(), wounded(), { ...treatment, procedureId: 'treat-in-vain' }),
    );
    expect(result.state).toEqual(wounded());
    expect(result.session.inventories.a?.slots).toContainEqual(stack('wood', 3));
  });

  it('counts the advantage of a profession once', () => {
    const result = success(run(startedSession(), wounded(), treatment));
    const [check] = result.events.flatMap((event) =>
      event.type === 'check-resolved' ? [event.result] : [],
    );
    expect(check?.modifiers.entries.filter(({ source }) => source === 'profession')).toEqual([
      { id: 'profession.smith', source: 'profession', label: 'profession.smith', value: 3 },
    ]);
  });
});

describe('injuries', () => {
  it('make checks harder until rest and care are complete', () => {
    const session = startedSession();
    let state = wounded();
    const chance = () =>
      calculateOutcomeProbabilities(
        checkSpecification(
          session,
          {
            checkId: 'x',
            characterId: 'a',
            skillId: 'smithing',
            difficulty: 14,
            policy: { id: 'x', criticalFailure: null, partialSuccess: null, criticalSuccess: null },
          },
          sessionRules(state),
        ),
      ).fullSuccess;
    const before = chance();
    const own = { performerId: 'a', patientId: 'a' };
    state = success(perform(state, session, command('rest', own))).state;
    expect(refused(perform(state, session, command('rest', own))).reason).toBe('recovery-too-soon');
    expect(refused(perform(state, atRound(session, 1), command('rest', own))).reason).toBe(
      'recovery-too-soon',
    );
    state = success(perform(state, atRound(session, 2), command('rest', own))).state;
    expect(state.effects).toHaveLength(1);
    const treated = success(
      perform(state, session, command('treat', { ...own, effectId: 'wound-1' })),
    );
    expect(treated.events.at(-1)).toMatchObject({ type: 'effect-ended', reason: 'treated' });
    ({ state } = treated);
    expect(chance()).toBeGreaterThan(before);
  });

  it('are treated in a clinic, together with stacks, even when incapacitated', () => {
    const { session, state } = downed();
    const b = { kind: 'character', characterId: 'b' } as const;
    const ill = ['1', '2', '3'].reduce(
      (current, id) =>
        applyEffectsRequest(
          current,
          session,
          request(id, 'poison', { subject: b, duration: null }),
          EFFECTS_RULES,
        ).state,
      reactToEffectsEvent(state, session, clockAdvanced('world', 5, 0), EFFECTS_RULES).state,
    );
    expect(characterCondition(ill, 'b')).toBe('incapacitated');
    const stocked = { ...session, storage: { items: [stack('herbs', 2)] } };
    const result = success(perform(ill, stocked, command('clinic', { performerId: 'b' })));
    expect(result.state.effects).toEqual([]);
    expect(result.session.storage.items).toEqual([]);
    expect(characterCondition(result.state, 'b')).toBe('able');
  });
});

describe('fatigue', () => {
  const session = createTestSession();
  const tire = (state: EffectsState, amount: number) =>
    changeFatigue(state, session, { characterId: 'a', amount, reason: 'march' }, EFFECTS_RULES);

  it('stays within its limits, and only the highest stage counts', () => {
    const at = (amount: number) => {
      const { state } = tire(createEffectsState(), amount);
      const { canAct, modifiers } = createEffectProvider(state, EFFECTS_RULES)(A);
      return [state.characters.a?.fatigue ?? 0, canAct, modifiers.map(({ value }) => value)];
    };
    expect([1, 2, 5, 99].map(at)).toEqual([
      [1, true, []],
      [2, true, [-1]],
      [5, false, [-3]],
      [6, false, [-3]],
    ]);
    expect(tire(createEffectsState(), -1).events).toEqual([]);
    expect(tire(createEffectsState(), 2).events).toEqual([
      { type: 'fatigue-changed', characterId: 'a', from: 0, to: 2, reason: 'march' },
    ]);
    expect(() => tire(createEffectsState(), 0.5)).toThrow(RangeError);
  });

  it('gets less by resting', () => {
    const { state } = tire(createEffectsState(), 3);
    const rest = command('rest', { patientId: 'a' });
    expect(success(perform(state, session, rest)).state.characters.a?.fatigue).toBe(1);
  });
});

describe('saving', () => {
  const { session, state: fallen } = downed();
  const full = [
    request('1', 'test-burning'),
    request('2', 'wound', { duration: null }),
    request('3', 'poison', { subject: ENEMY, duration: null }),
    request('4', 'rooted', { duration: { clock: 'combat', rounds: 3 } }),
    request('5', 'rooted'),
  ].reduce(
    (current, each) =>
      applyEffectsRequest(current, session, each, EFFECTS_RULES, inCombat(1)).state,
    fallen,
  );
  const rested = success(perform(full, session, command('rest', { patientId: 'a' })));
  const now = atRound(session, 1);
  const { state } = reactToEffectsEvent(
    changeFatigue(
      rested.state,
      session,
      { characterId: 'c', amount: 4, reason: 'march' },
      EFFECTS_RULES,
    ).state,
    now,
    clockAdvanced('world', 1),
    EFFECTS_RULES,
  );
  const saved = jsonCopy(serializeEffectsState(state)) as Record<string, unknown>;
  const load = (data: unknown) => deserializeEffectsState(data, now, EFFECTS_RULES);

  it('restores the same state, and continues the same way', () => {
    const restored = load(saved);
    expect(restored).toEqual(state);
    const again = (current: EffectsState) =>
      reactToEffectsEvent(current, now, clockAdvanced('world', 1), EFFECTS_RULES);
    expect(again(restored)).toMatchObject({ requests: [], events: [] });
    const repeated = applyEffectsRequest(restored, now, request('5', 'rooted'), EFFECTS_RULES);
    expect(repeated.state).toBe(restored);
    const next = (current: EffectsState) =>
      reactToEffectsEvent(current, atRound(now, 2), clockAdvanced('world', 2), EFFECTS_RULES);
    expect(next(restored)).toEqual(next(state));
    expect(next(restored).requests).toHaveLength(1);
  });

  const [first] = saved.effects as Record<string, unknown>[];
  const lost = (change: object) => {
    const characters = saved.characters as Record<string, { lost: object }>;
    return { characters: { b: { ...characters.b, lost: { ...characters.b?.lost, ...change } } } };
  };
  it.each<[string, object]>([
    ['another version', { version: 2 }],
    ['an effect twice', { effects: [first, first] }],
    ['a sequence of the future', { nextSequence: 1 }],
    ['an unknown definition', { effects: [{ ...first, definitionId: 'no' }] }],
    ['an effect of the future', { effects: [{ ...first, appliedAt: 9 }] }],
    ['an effect without its clock', { effects: [{ ...first, combatId: 'combat-1' }] }],
    ['a negative treatment', { effects: [{ ...first, treated: { rest: -1, care: 0 } }] }],
    ['an effect of a combat that is over', { endedCombatIds: ['combat-1'] }],
    ['a stranger', { characters: { z: { lost: null, fatigue: 0, waiting: {} } } }],
    ['too much fatigue', { characters: { a: { lost: null, fatigue: 7, waiting: {} } } }],
    ['a clock ahead of the session', { world: { elapsedRounds: 2, turns: {} } }],
    ['an unknown condition', lost({ condition: 'dead' })],
    ['someone stabilized in danger', lost({ stabilized: true })],
    ['nothing', { effects: null }],
  ])('rejects %s', (_, change) => {
    expect(() => load({ ...saved, ...change })).toThrow(RangeError);
  });
});
