import { describe, expect, it } from 'vitest';

import {
  activeTurn,
  advanceWorldClock,
  beginRound,
  createExplorationTurns,
  createRandom,
  createUniformFixture,
  currentParticipant,
  endTurn,
  findPath,
  findReachableTiles,
  PROVISIONAL_EXPLORATION_TURN_CONFIG,
  remainingRounds,
  reorderExploration,
  resumeExploration,
  rollDice,
  setEligibility,
  spendPoints,
  startDuration,
  startExplorationTurn,
  suspendExploration,
  type ExplorationTurns,
  type TurnEvent,
} from '../../src/index.js';
import {
  done,
  EXPLORATION,
  newRound,
  PARTY,
  playRound,
  slots,
  start,
  startedTurn,
} from './helpers.js';

const play = (state: ExplorationTurns, random = createRandom('turns')) =>
  playRound(state, (current, id) => start(current, id, random));

describe('the party', () => {
  it('has exactly four different characters', () => {
    for (const ids of [[], PARTY.slice(1), [...PARTY, 'elena'], ['ana', 'ana', 'b', 'c']]) {
      expect(() => createExplorationTurns(slots(ids))).toThrow(RangeError);
    }
    expect(() => createExplorationTurns(slots(['', 'a', 'b', 'c']))).toThrow(RangeError);
  });

  it.each([
    [1, [1, 1, 1, 1]],
    [2, [1, 2, 1, 2]],
    [3, [1, 2, 3, 1]],
    [4, [1, 2, 3, 4]],
  ])('takes the same turns with %i human players', (_, owners) => {
    const random = createRandom('humans');
    const events: TurnEvent[] = [];
    const turnsOf = new Map<number, number>();
    let state = newRound();
    for (let id = currentParticipant(state); id; id = currentParticipant(state)) {
      // The human decides for the character. The engine only ever hears about the character.
      const owner = owners[PARTY.indexOf(id)] ?? 0;
      turnsOf.set(owner, (turnsOf.get(owner) ?? 0) + 1);
      const started = done(start(state, id, random));
      const ended = done(endTurn(started.state, id));
      events.push(...started.events, ...ended.events);
      state = ended.state;
    }
    for (const [owner, turns] of turnsOf) {
      expect(turns).toBe(owners.filter((each) => each === owner).length);
    }
    const started = events.filter(({ type }) => type === 'turn-started');
    expect(started.map((event) => 'participantId' in event && event.participantId)).toEqual(PARTY);
    expect(state.clock.elapsedRounds).toBe(1);
  });
});

describe('rounds', () => {
  it('give every character one turn, in order, every round', () => {
    const first = play(createExplorationTurns(slots(PARTY)));
    const second = play(first.state);
    expect([first.acted, second.acted]).toEqual([PARTY, PARTY]);
    expect(second.state).toMatchObject({ round: 2, phase: { status: 'between-rounds' } });
  });

  it('report every transition in order', () => {
    const begun = done(
      beginRound(createExplorationTurns(slots(PARTY, ['bruno', 'carla', 'dario']))),
    );
    expect(begun.events).toEqual([{ type: 'round-started', context: 'exploration', round: 1 }]);
    const started = done(start(begun.state, 'ana'));
    expect(started.events).toMatchObject([
      { type: 'turn-started', participantId: 'ana', round: 1 },
    ]);
    expect(done(endTurn(started.state, 'ana')).events).toMatchObject([
      { type: 'turn-ended', participantId: 'ana' },
      { type: 'round-completed', context: 'exploration', round: 1 },
      { type: 'clock-advanced', clock: 'world', from: 0, to: 1, reason: 'round-completed' },
    ]);
  });

  it('reject commands that do not fit the phase', () => {
    const waiting = createExplorationTurns(slots(PARTY));
    const random = createRandom('turns');
    const before = random.serialize();
    expect(start(waiting, 'ana', random)).toMatchObject({ reason: 'no-round-in-progress' });
    expect(endTurn(waiting, 'ana')).toMatchObject({ reason: 'no-round-in-progress' });
    expect(beginRound(newRound())).toMatchObject({ reason: 'round-in-progress' });
    expect(start(newRound(), 'bruno', random)).toMatchObject({ reason: 'not-current-participant' });
    expect(endTurn(newRound(), 'ana')).toMatchObject({ reason: 'turn-not-started' });
    expect(endTurn(startedTurn(), 'bruno')).toMatchObject({ reason: 'not-current-participant' });
    expect(random.serialize()).toEqual(before);
  });

  it('can use another order, but only from the next round', () => {
    const order = [...PARTY].reverse();
    const reordered = done(reorderExploration(createExplorationTurns(slots(PARTY)), order));
    expect(reordered.events).toEqual([
      { type: 'turn-order-changed', context: 'exploration', order },
    ]);
    expect(play(reordered.state).acted).toEqual(order);
    expect(reorderExploration(newRound(), order)).toMatchObject({ reason: 'round-in-progress' });
    for (const invalid of [PARTY.slice(1), [...PARTY.slice(1), 'elena'], [...PARTY, 'elena']]) {
      expect(() => reorderExploration(reordered.state, invalid)).toThrow(RangeError);
    }
  });
});

describe('eligibility', () => {
  const change = (state: ExplorationTurns, participantId: string, eligible: boolean) =>
    done(setEligibility(state, [{ participantId, eligible }]));

  it('decides who is skipped, from the first turn on', () => {
    const { acted } = play(createExplorationTurns(slots(PARTY, ['ana', 'carla'])));
    expect(acted).toEqual(['bruno', 'dario']);
    expect(beginRound(createExplorationTurns(slots(PARTY, PARTY)))).toMatchObject({
      reason: 'no-eligible-participants',
    });
  });

  it('passes on a turn that has not started', () => {
    const passed = change(newRound(), 'ana', false);
    expect(currentParticipant(passed.state)).toBe('bruno');
    expect(passed.events).toMatchObject([
      { type: 'eligibility-changed', participantId: 'ana', eligible: false },
    ]);
    // Their place has been passed, so they wait for the next round.
    const back = change(passed.state, 'ana', true).state;
    expect(currentParticipant(back)).toBe('bruno');
    expect(back.participants.map(({ participantId }) => participantId)).toEqual(PARTY);
  });

  it('completes the round when nobody is left', () => {
    const { state, events } = done(setEligibility(newRound(), slots(PARTY, PARTY)));
    expect(state).toMatchObject({
      phase: { status: 'between-rounds' },
      clock: { elapsedRounds: 1 },
    });
    expect(events.map(({ type }) => type)).toEqual([
      ...PARTY.map(() => 'eligibility-changed'),
      'round-completed',
      'clock-advanced',
    ]);
  });

  it('leaves a started turn open, to be ended explicitly', () => {
    const { state } = change(startedTurn(), 'ana', false);
    expect(activeTurn(state)?.participantId).toBe('ana');
    expect(currentParticipant(done(endTurn(state, 'ana')).state)).toBe('bruno');
  });

  it('includes later places in the same round', () => {
    const alone = newRound(['bruno', 'carla', 'dario']);
    const joined = change(done(start(alone, 'ana')).state, 'dario', true).state;
    expect(currentParticipant(done(endTurn(joined, 'ana')).state)).toBe('dario');
  });

  it('does nothing without a difference, and knows its participants', () => {
    const state = newRound();
    expect(change(state, 'ana', true)).toEqual({ ok: true, state, events: [] });
    expect(setEligibility(state, slots(['ana', 'elena'], ['ana']))).toMatchObject({
      reason: 'unknown-participant',
    });
    expect(() => setEligibility(state, slots(['ana', 'ana']))).toThrow(RangeError);
  });
});

describe('movement rolls', () => {
  it('come from the given source, and are reported', () => {
    const { state, events } = done(start(newRound(), 'ana', createRandom('roll')));
    const roll = rollDice(createRandom('roll'), EXPLORATION.movement.dice);
    expect(events[0]).toMatchObject({
      movement: { policyId: 'test-movement', roll, points: roll.total },
      action: { policyId: 'test-action', roll: null, points: 4 },
    });
    expect(activeTurn(state)?.budgets.movement.remaining).toBe(roll.total);
  });

  it('happen once per turn, however often it is started', () => {
    const random = createRandom('once');
    const { state } = done(start(newRound(), 'ana', random));
    const before = random.serialize();
    expect(start(state, 'ana', random)).toEqual({ ok: false, reason: 'turn-already-started' });
    const ended = done(endTurn(state, 'ana')).state;
    expect(start(ended, 'ana', random)).toMatchObject({ reason: 'not-current-participant' });
    expect(random.serialize()).toEqual(before);
  });

  it('do not happen when the configuration is invalid', () => {
    const random = createRandom('invalid');
    const before = random.serialize();
    const config = { ...EXPLORATION, action: { id: 'action', points: -1 } };
    expect(() =>
      startExplorationTurn(newRound(), { participantId: 'ana', config }, random),
    ).toThrow(RangeError);
    expect(random.serialize()).toEqual(before);
  });

  it('follow the policy and the adjustments of each budget', () => {
    const { state } = done(
      startExplorationTurn(
        newRound(),
        {
          participantId: 'ana',
          config: { ...EXPLORATION, movement: { id: 'one', dice: { count: 1, sides: 1 } } },
          movement: { modifiers: [{ source: 'sandals', amount: 2 }] },
          action: { restrictions: [{ source: 'tired', maximum: 1 }] },
        },
        createRandom('any'),
      ),
    );
    expect(activeTurn(state)?.budgets).toMatchObject({
      movement: { capacity: 3 },
      action: { capacity: 1 },
    });
  });

  it('are reproducible over several rounds', () => {
    const run = () => {
      const random = createRandom('same');
      return play(play(newRoundless(), random).state, random).state;
    };
    const newRoundless = () => createExplorationTurns(slots(PARTY));
    expect(run()).toEqual(run());
  });

  it('accept the provisional configuration', () => {
    const { state } = done(
      startExplorationTurn(
        newRound(),
        { participantId: 'ana', config: PROVISIONAL_EXPLORATION_TURN_CONFIG },
        createRandom('provisional'),
      ),
    );
    const { movement, action } = activeTurn(state)?.budgets ?? {};
    expect(movement?.capacity).toBeGreaterThanOrEqual(1);
    expect(movement?.capacity).toBeLessThanOrEqual(6);
    expect(action?.capacity).toBe(2);
  });
});

describe('the board', () => {
  it('uses the remaining movement points and gives back the cost', () => {
    const board = createUniformFixture();
    const position = { q: 0, r: 0 };
    const config = { ...EXPLORATION, movement: { id: 'three', dice: { count: 3, sides: 1 } } };
    let state = done(
      startExplorationTurn(newRound(), { participantId: 'ana', config }, createRandom('board')),
    ).state;
    const remaining = () => activeTurn(state)?.budgets.movement.remaining ?? 0;
    expect(findReachableTiles(board, position, remaining())).toHaveLength(37);

    const target = { q: 2, r: 0 };
    const route = findPath(board, position, target);
    if (!route.found) throw new Error(route.reason);
    state = done(spendPoints(state, 'ana', { movement: route.cost })).state;
    expect(remaining()).toBe(1);

    const reachable = findReachableTiles(board, target, remaining());
    expect(reachable.every(({ cost }) => cost <= 1)).toBe(true);
    const back = findPath(board, target, position);
    if (!back.found) throw new Error(back.reason);
    expect(spendPoints(state, 'ana', { movement: back.cost })).toMatchObject({
      reason: 'insufficient-points',
      missing: { movement: 1, action: 0 },
    });
  });
});

describe('suspension', () => {
  it('preserves everything until exploration is resumed', () => {
    const state = done(spendPoints(startedTurn(), 'ana', { movement: 1, action: 2 })).state;
    const suspended = suspendExploration(state, 'combat');
    expect(suspended.events).toEqual([
      { type: 'context-suspended', context: 'exploration', reason: 'combat' },
    ]);
    const resumed = resumeExploration(suspended.state);
    expect(resumed.state).toEqual(state);
    expect(resumed.events).toEqual([
      { type: 'context-resumed', context: 'exploration', reason: 'combat' },
    ]);
    expect(() => suspendExploration(state, '')).toThrow(RangeError);
  });
});

describe('the world clock', () => {
  it('can advance explicitly, without changing the round', () => {
    const state = startedTurn();
    const advanced = advanceWorldClock(state, 2, 'combat');
    expect(advanced.state).toEqual({ ...state, clock: { kind: 'world', elapsedRounds: 2 } });
    expect(advanced.events).toEqual([
      { type: 'clock-advanced', clock: 'world', from: 0, to: 2, reason: 'combat' },
    ]);
    for (const rounds of [0, -1, 1.5]) {
      expect(() => advanceWorldClock(state, rounds, 'combat')).toThrow(RangeError);
    }
  });

  it('measures durations', () => {
    const state = createExplorationTurns(slots(PARTY));
    const duration = startDuration(state.clock, 2);
    expect(remainingRounds(duration, state.clock)).toBe(2);
    const later = play(state).state;
    expect(remainingRounds(duration, later.clock)).toBe(1);
    expect(remainingRounds(duration, advanceWorldClock(later, 5, 'travel').state.clock)).toBe(0);
    expect(() => remainingRounds(startDuration(later.clock, 1), state.clock)).toThrow(RangeError);
    const combat = { ...later.clock, kind: 'combat' } as unknown as typeof later.clock;
    expect(() => remainingRounds(duration, combat)).toThrow(RangeError);
    expect(() => startDuration(state.clock, 0)).toThrow(RangeError);
  });
});
