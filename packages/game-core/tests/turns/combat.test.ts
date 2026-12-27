import { describe, expect, it } from 'vitest';

import {
  activeTurn,
  beginRound,
  createCombatTurns,
  createRandom,
  currentParticipant,
  PROVISIONAL_COMBAT_TURN_CONFIG,
  PROVISIONAL_INITIATIVE_POLICY,
  resumeExploration,
  rollDice,
  rollInitiative,
  setEligibility,
  startCombatTurn,
  suspendExploration,
} from '../../src/index.js';
import {
  COMBAT,
  done,
  INITIATIVE,
  newCombat,
  playCombatRound,
  slots,
  startedTurn,
} from './helpers.js';

const IDS = ['ana', 'minotaur', 'bruno', 'harpy', 'ally'];

describe('initiative', () => {
  it('rolls once per participant, in the given order, and sorts by total', () => {
    const random = createRandom('initiative');
    const expected = createRandom('initiative');
    const modifiers = [
      { source: 'dexterity', amount: 2 },
      { source: 'blessing', amount: -1 },
    ];
    const { entries } = rollInitiative(
      IDS.map((participantId) => ({ participantId, initiativeModifiers: modifiers })),
      INITIATIVE,
      random,
    );
    const rolls = IDS.map((id) => [id, rollDice(expected, INITIATIVE.dice)] as const);
    expect(random.serialize()).toEqual(expected.serialize());
    for (const [id, roll] of rolls) {
      expect(entries.find(({ participantId }) => participantId === id)).toEqual({
        participantId: id,
        roll,
        modifiers,
        total: roll.total + 1,
      });
    }
    const totals = entries.map(({ total }) => total);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
  });

  it('lets modifiers decide', () => {
    const { entries } = rollInitiative(
      [
        { participantId: 'slow' },
        { participantId: 'fast', initiativeModifiers: [{ source: 'dexterity', amount: 100 }] },
      ],
      INITIATIVE,
      createRandom('any'),
    );
    expect(entries.map(({ participantId }) => participantId)).toEqual(['fast', 'slow']);
  });

  it('keeps the given order on ties', () => {
    const policy = { id: 'always-tied', dice: { count: 1, sides: 1 } };
    for (const ids of [IDS, [...IDS].reverse()]) {
      const { state } = createCombatTurns(slots(ids), policy, createRandom('tie'));
      expect(state.participants.map(({ participantId }) => participantId)).toEqual(ids);
    }
  });

  it('draws nothing when an argument is invalid', () => {
    const random = createRandom('invalid');
    const before = random.serialize();
    const attempts = [
      () => createCombatTurns([], INITIATIVE, random),
      () => createCombatTurns(slots(['ana', 'ana']), INITIATIVE, random),
      () => createCombatTurns(slots(IDS), { id: 'x', dice: { count: 1, sides: 0 } }, random),
      () =>
        rollInitiative(
          [
            { participantId: 'ana' },
            { participantId: 'b', initiativeModifiers: [{ source: 'x', amount: NaN }] },
          ],
          INITIATIVE,
          random,
        ),
    ];
    for (const attempt of attempts) expect(attempt).toThrow(RangeError);
    expect(random.serialize()).toEqual(before);
  });
});

describe('combat turns', () => {
  it.each([1, 2, 5])('work with %i participants', (size) => {
    const ids = IDS.slice(0, size);
    const { state, acted } = playCombatRound(newCombat(slots(ids)));
    expect([...acted].sort()).toEqual([...ids].sort());
    expect(state.clock).toEqual({ kind: 'combat', elapsedRounds: 1 });
  });

  it('keep the order of the only initiative roll in every round', () => {
    const combat = newCombat(slots(IDS));
    const order = combat.initiative.entries.map(({ participantId }) => participantId);
    const first = playCombatRound(combat);
    const second = playCombatRound(first.state);
    expect([first.acted, second.acted]).toEqual([order, order]);
    expect(second.state.initiative).toEqual(combat.initiative);
  });

  it('begin with fixed budgets, modified and restricted separately', () => {
    const state = done(beginRound(newCombat(slots(IDS)))).state;
    const participantId = currentParticipant(state) ?? '';
    const plain = done(startCombatTurn(state, { participantId, config: COMBAT }));
    expect(plain.events).toMatchObject([
      { type: 'turn-started', context: 'combat', movement: { roll: null, points: 5 } },
    ]);
    expect(activeTurn(plain.state)?.budgets.action.capacity).toBe(1);
    expect(startCombatTurn(plain.state, { participantId, config: COMBAT })).toMatchObject({
      reason: 'turn-already-started',
    });

    const changed = done(
      startCombatTurn(state, {
        participantId,
        config: COMBAT,
        movement: { restrictions: [{ source: 'immobilized', maximum: 0 }] },
        action: { modifiers: [{ source: 'blessed', amount: 1 }] },
      }),
    ).state;
    expect(activeTurn(changed)?.budgets).toMatchObject({
      movement: { capacity: 0 },
      action: { capacity: 2 },
    });
  });

  it('skip whoever stops being eligible, without changing the order', () => {
    const combat = newCombat(slots(IDS));
    const down = done(setEligibility(combat, [{ participantId: 'harpy', eligible: false }])).state;
    const order = combat.participants.map(({ participantId }) => participantId);
    expect(playCombatRound(down).acted).toEqual(order.filter((id) => id !== 'harpy'));
    expect(down.participants.map(({ participantId }) => participantId)).toEqual(order);
  });

  it('accept the provisional configuration', () => {
    const { state } = createCombatTurns(
      slots(IDS),
      PROVISIONAL_INITIATIVE_POLICY,
      createRandom('provisional'),
    );
    const round = done(beginRound(state)).state;
    const turn = done(
      startCombatTurn(round, {
        participantId: currentParticipant(round) ?? '',
        config: PROVISIONAL_COMBAT_TURN_CONFIG,
      }),
    ).state;
    expect(activeTurn(turn)?.budgets).toMatchObject({
      movement: { capacity: 3 },
      action: { capacity: 2 },
    });
  });
});

it('does not advance world time during a combat', () => {
  const exploration = startedTurn();
  const { state: suspended } = suspendExploration(exploration, 'combat');
  let combat = newCombat(slots(IDS));
  for (let round = 0; round < 3; round++) combat = playCombatRound(combat).state;
  expect(combat.clock.elapsedRounds).toBe(3);
  expect(resumeExploration(suspended).state).toEqual(exploration);
  expect(exploration.clock.elapsedRounds).toBe(0);
});
