import { describe, expect, it } from 'vitest';

import {
  applyEffectsRequest,
  beginRound,
  characterCondition,
  createEffectProvider,
  createEffectsState,
  endTurn,
  parseIntegrationMessage,
  reactToEffectsEvent,
  resumeSession,
  startCombatTurn,
  createCombatTurns,
  createRandom,
  PROVISIONAL_COMBAT_TURN_CONFIG,
  PROVISIONAL_INITIATIVE_POLICY,
  suspendSession,
  type ApplyEffectRequest,
  type EffectsState,
  type IntegrationEvent,
  type SessionCommand,
  type SessionEvent,
} from '../../src/index.js';
import { burning, combatEnded } from '../integration/fixtures.js';
import { createTestSession, done, execute, startedSession } from '../session/helpers.js';
import {
  A,
  amounts,
  atRound,
  carryOut,
  clockAdvanced,
  EFFECTS_RULES,
  ENEMY,
  inCombat,
  request,
  withConditions,
} from './helpers.js';

const session = createTestSession();
const combat = (rounds: number) => ({ duration: { clock: 'combat', rounds } }) as const;
const world = (rounds: number) => ({ duration: { clock: 'world', rounds } }) as const;

const applied = (...requests: readonly ApplyEffectRequest[]): EffectsState =>
  requests.reduce(
    (state, each) => applyEffectsRequest(state, session, each, EFFECTS_RULES, inCombat()).state,
    createEffectsState(),
  );
const react = (
  state: EffectsState,
  event: SessionEvent | IntegrationEvent,
  rules = EFFECTS_RULES,
  context = {},
) => {
  const isWorld = event.type === 'clock-advanced' && event.clock === 'world';
  const at = isWorld ? atRound(session, event.to) : session;
  return reactToEffectsEvent(state, at, event, rules, context);
};
/** Amounts requested in each of the rounds that follow. */
const ticks = (state: EffectsState, clock: 'world' | 'combat', rounds: number): number[][] => {
  let current = state;
  return Array.from({ length: rounds }, (_, index) => {
    const context = clock === 'combat' ? inCombat(index + 1) : {};
    const result = react(current, clockAdvanced(clock, index + 1), EFFECTS_RULES, context);
    current = result.state;
    return amounts(result.requests);
  });
};
const health = (from: number, to: number, characterId = 'a') =>
  ({ type: 'health-changed', characterId, from, to, reason: 'test' }) as const;

describe('ticks at the end of a round', () => {
  it('tick as often as the effect has rounds, and then the effect is over', () => {
    const state = applied(request('1', 'test-burning', world(2)));
    expect(ticks(state, 'world', 3)).toEqual([[-2], [-2], []]);
    const last = react(react(state, clockAdvanced('world', 1)).state, clockAdvanced('world', 2));
    expect(last.requests).toHaveLength(1);
    expect(last.events).toMatchObject([{ type: 'effect-ended', reason: 'expired' }]);
    expect(last.state.effects).toEqual([]);
  });

  it('are requests as the contract describes them, with an identifier of the effect', () => {
    const { requests } = react(
      applied(request('test-burning', 'test-burning')),
      clockAdvanced('world', 1),
    );
    expect(requests).toEqual([burning]);
    expect(requests.map(parseIntegrationMessage)).toEqual(requests);
  });

  it('count an event once', () => {
    const once = react(applied(request('1', 'test-burning')), clockAdvanced('world', 1));
    const again = react(once.state, clockAdvanced('world', 1));
    expect(again).toMatchObject({ requests: [], events: [] });
    expect(again.state).toBe(once.state);
  });

  it('do not count a round that was completed before the effect came', () => {
    const at = atRound(session, 1);
    const { state } = applyEffectsRequest(
      createEffectsState(),
      at,
      request('1', 'test-burning'),
      EFFECTS_RULES,
    );
    expect(react(state, clockAdvanced('world', 1)).requests).toEqual([]);
    expect(react(state, clockAdvanced('world', 2)).requests).toHaveLength(1);
  });

  it('follow a clock that jumps, round by round, until each effect ends', () => {
    const state = applied(
      request('1', 'test-burning', world(2)),
      request('2', 'regeneration', world(3)),
    );
    const { requests, state: after } = react(state, clockAdvanced('world', 5, 0));
    expect(amounts(requests)).toEqual([-2, 1, -2, 1, 1]);
    expect(after.effects).toEqual([]);
  });

  it('tick once for refreshed effects, and once for all stacks', () => {
    const burnt = applied(request('1', 'test-burning'), request('2', 'test-burning'));
    expect(ticks(burnt, 'world', 1)).toEqual([[-2]]);
    const poisoned = applied(...['1', '2', '3'].map((id) => request(id, 'poison')));
    expect(ticks(poisoned, 'world', 1)).toEqual([[-2]]);
    const healed = applied(request('1', 'regeneration'), request('2', 'regeneration'));
    expect(ticks(healed, 'world', 1)).toEqual([[1, 1]]);
  });

  it('go on without a duration', () => {
    const state = applied(request('1', 'poison', { duration: null }));
    expect(ticks(state, 'world', 3)).toEqual([[-1], [-1], [-1]]);
  });
});

describe('two clocks', () => {
  const state = applied(
    request('world', 'test-burning', world(1)),
    request('tactical', 'poison', combat(2)),
    request('enemy', 'regeneration', { subject: ENEMY, ...combat(1) }),
  );

  it('leaves effects of the world as they are during a combat', () => {
    expect(ticks(state, 'combat', 3)).toEqual([[-1, 1], [-1], []]);
    const { state: after } = react(
      state,
      clockAdvanced('combat', 9, 0),
      EFFECTS_RULES,
      inCombat(9),
    );
    expect(after.effects.map(({ effectId }) => effectId)).toEqual(['world']);
    expect(ticks(after, 'world', 1)).toEqual([[-2]]);
  });

  it('does not mix up combats', () => {
    const other = react(state, clockAdvanced('combat', 1), EFFECTS_RULES, inCombat(1, 'combat-2'));
    expect(other.requests).toEqual([]);
    expect(other.state.effects).toEqual(state.effects);
  });

  it('needs to know the combat', () => {
    expect(() => react(state, clockAdvanced('combat', 1))).toThrow('needs the combat');
  });
});

describe('ticks in turns', () => {
  it('follow the turns of the subject, with the real turn engine, once', () => {
    const ids = ['a', 'enemy-1'];
    const { state: created } = createCombatTurns(
      ids.map((participantId) => ({ participantId, eligible: true })),
      PROVISIONAL_INITIATIVE_POLICY,
      createRandom('turns'),
    );
    let turns = created;
    let state = applied(
      request('1', 'bleed-at-start', combat(2)),
      request('2', 'bleed-at-end', { subject: ENEMY, ...combat(2) }),
    );
    const seen: string[] = [];
    const follow = (events: readonly SessionEvent[]) => {
      for (const event of [...events, ...events]) {
        const result = react(state, event, EFFECTS_RULES, inCombat(turns.clock.elapsedRounds));
        state = result.state;
        for (const each of result.requests) {
          if (each.type !== 'change-health') continue;
          seen.push(`${event.type} ${each.subject.kind} ${each.amount}`);
        }
      }
    };
    const take = (transition: ReturnType<typeof beginRound<typeof turns>>) => {
      if (!transition.ok) throw new Error(transition.reason);
      turns = transition.state;
      follow(transition.events);
    };
    for (let round = 1; round <= 3; round += 1) {
      take(beginRound(turns));
      for (const { participantId } of turns.participants) {
        take(startCombatTurn(turns, { participantId, config: PROVISIONAL_COMBAT_TURN_CONFIG }));
        take(endTurn(turns, participantId));
      }
    }
    expect(seen.toSorted()).toEqual([
      'turn-ended enemy -1',
      'turn-ended enemy -1',
      'turn-started character -1',
      'turn-started character -1',
    ]);
    expect(state.effects).toEqual([]);
  });

  it('do not follow exploration for an effect of a combat', () => {
    const started = done(execute(createTestSession(), { type: 'begin-round' })).session;
    const { events } = done(execute(started, { type: 'start-turn', characterId: 'a' }));
    const [event] = events;
    if (!event) throw new Error('No event');
    const tactical = applied(request('1', 'bleed-at-start', combat(2)));
    expect(react(tactical, event).requests).toEqual([]);
    const lasting = applied(request('1', 'bleed-at-start', world(2)));
    expect(amounts(react(lasting, event).requests)).toEqual([-1]);
  });
});

describe('0 health', () => {
  it('makes someone downed, who can neither act nor move', () => {
    const { state, events } = react(createEffectsState(), health(5, 0));
    expect(events).toEqual([
      { type: 'condition-changed', characterId: 'a', from: 'able', to: 'downed' },
    ]);
    expect(createEffectProvider(state, EFFECTS_RULES)(A)).toMatchObject({
      condition: 'downed',
      canAct: false,
      canMove: false,
    });
    expect(characterCondition(state, 'b')).toBe('able');
    expect(react(state, health(5, 0)).state).toBe(state);
    expect(react(createEffectsState(), health(5, 1)).events).toEqual([]);
  });

  it('follows the policy of the context', () => {
    const rules = withConditions({
      zeroHealth: { exploration: 'incapacitated', combat: 'downed' },
    });
    expect(characterCondition(react(createEffectsState(), health(5, 0), rules).state, 'a')).toBe(
      'incapacitated',
    );
    const fighting = react(createEffectsState(), health(5, 0), rules, inCombat(3)).state;
    expect(characterCondition(fighting, 'a')).toBe('downed');
  });

  it.each([
    ['world', 3],
    ['combat', 2],
  ] as const)('leaves a limited time to rescue on the %s clock', (clock, rounds) => {
    const context = clock === 'combat' ? inCombat() : {};
    let { state } = react(createEffectsState(), health(5, 0), EFFECTS_RULES, context);
    for (let round = 1; round <= rounds; round += 1) {
      expect(characterCondition(state, 'a')).toBe('downed');
      state = react(
        state,
        clockAdvanced(clock, round),
        EFFECTS_RULES,
        clock === 'combat' ? inCombat(round) : {},
      ).state;
    }
    expect(characterCondition(state, 'a')).toBe('incapacitated');
  });

  it('has no limit when there is none', () => {
    const rules = withConditions({ rescueRounds: { exploration: null, combat: null } });
    const { state } = react(createEffectsState(), health(5, 0), rules);
    const later = react(state, clockAdvanced('world', 99, 0), rules).state;
    expect(characterCondition(later, 'a')).toBe('downed');
  });

  it('ends with healing only where the policy says so', () => {
    const { state } = react(createEffectsState(), health(5, 0));
    expect(react(state, health(0, 2)).events).toEqual([
      { type: 'condition-changed', characterId: 'a', from: 'downed', to: 'able' },
    ]);
    const never = withConditions({ healingRevives: [] });
    expect(react(state, health(0, 2), never).state).toBe(state);
  });

  it('after a combat, incapacitates or gives the time of exploration', () => {
    const { state } = react(createEffectsState(), health(5, 0), EFFECTS_RULES, inCombat());
    expect(characterCondition(react(state, combatEnded).state, 'a')).toBe('incapacitated');
    const rules = withConditions({ afterCombat: 'downed' });
    const after = react(state, combatEnded, rules).state;
    expect(after.characters.a?.lost).toEqual({
      condition: 'downed',
      stabilized: false,
      combatId: null,
      rescue: { clock: 'world', startedAt: 0, rounds: 3 },
    });
  });
});

it('brings a character down by poison while exploring, with real sessions', () => {
  let current = startedSession();
  let state = applied(request('1', 'poison', { duration: null }), request('2', 'poison', world(9)));
  const play = (command: SessionCommand) => {
    const result = done(execute(current, command));
    current = result.session;
    let queue: readonly (SessionEvent | IntegrationEvent)[] = result.events;
    while (queue.length > 0) {
      const next: SessionEvent[] = [];
      for (const event of queue) {
        const reaction = reactToEffectsEvent(state, current, event, EFFECTS_RULES);
        const carried = carryOut(reaction);
        ({ session: current } = carried);
        ({ state } = reaction);
        next.push(...carried.events);
      }
      queue = next;
    }
  };
  // 13 health, and 2 less in every round. The turn of `a` has already started.
  play({ type: 'end-turn', characterId: 'a' });
  for (let round = 1; round <= 7; round += 1) {
    if (round > 1) play({ type: 'begin-round' });
    for (const characterId of round > 1 ? ['a', 'b', 'c', 'd'] : ['b', 'c', 'd']) {
      play({ type: 'start-turn', characterId });
      play({ type: 'end-turn', characterId });
    }
    expect(characterCondition(state, 'a')).toBe(round < 7 ? 'able' : 'downed');
  }
});

it('stays as it is while exploration is suspended', () => {
  const state = applied(request('1', 'test-burning'));
  const suspended = done(suspendSession(session, 'combat-1'));
  const resumed = done(resumeSession(suspended.session));
  for (const event of [...suspended.events, ...resumed.events]) {
    expect(react(state, event)).toMatchObject({ requests: [], events: [] });
    expect(react(state, event).state).toBe(state);
  }
});
