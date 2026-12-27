import { describe, expect, it } from 'vitest';

import {
  beginRound,
  changeBudgets,
  createExplorationTurns,
  currentParticipant,
  deserializeTurns,
  endTurn,
  spendPoints,
  startCombatTurn,
  suspendExploration,
  type RunningTurns,
  type SuspendedExploration,
} from '../../src/index.js';
import {
  COMBAT,
  done,
  newCombat,
  newRound,
  PARTY,
  playCombatRound,
  slots,
  startedTurn,
} from './helpers.js';

type State = RunningTurns | SuspendedExploration;
const parsed = (state: State): unknown => JSON.parse(JSON.stringify(state));

const spent = done(spendPoints(startedTurn(), 'ana', { movement: 1, action: 2 })).state;
const combat = done(beginRound(playCombatRound(newCombat(slots(['ana', 'wolf', 'bear']))).state));
const combatTurn = done(
  startCombatTurn(combat.state, {
    participantId: currentParticipant(combat.state) ?? '',
    config: COMBAT,
    movement: {
      modifiers: [{ source: 'x', amount: -0 }],
      restrictions: [{ source: 'y', maximum: 2 }],
    },
  }),
).state;

describe('deserializeTurns', () => {
  it.each<[string, State]>([
    ['before the first round', createExplorationTurns(slots(PARTY))],
    ['awaiting a turn', newRound(['ana'])],
    ['during a turn', spent],
    [
      'with granted points',
      done(changeBudgets(spent, 'ana', { reason: 'x', grant: { movement: 3 } })).state,
    ],
    ['after a turn', done(endTurn(spent, 'ana')).state],
    ['suspended', suspendExploration(spent, 'combat').state],
    ['in combat', combat.state],
    ['during a combat turn', combatTurn],
  ])('restores a state %s', (_, state) => {
    expect(deserializeTurns(parsed(state))).toEqual(state);
  });

  it('continues without rolling again', () => {
    const restored = deserializeTurns(parsed(spent)) as typeof spent;
    expect(endTurn(restored, 'ana')).toEqual(endTurn(spent, 'ana'));
  });

  it.each<[string, State, string, unknown]>([
    ['version', spent, 'version', 2],
    ['context', spent, 'context', 'other'],
    ['clock', spent, 'clock.kind', 'combat'],
    ['round', spent, 'round', 0],
    ['round ahead of the clock', spent, 'round', 7],
    ['number of characters', spent, 'participants', slots(['ana'])],
    ['eligibility', spent, 'participants.0.eligible', 1],
    ['duplicates', spent, 'participants.1.participantId', 'ana'],
    ['phase', spent, 'phase.status', 'paused'],
    ['stranger', spent, 'phase.participantId', 'elena'],
    ['ineligible awaited participant', newRound(), 'participants.0.eligible', false],
    ['negative points', spent, 'phase.budgets.action.remaining', -1],
    ['fractional points', spent, 'phase.budgets.action.remaining', 0.5],
    ['points above the capacity', spent, 'phase.budgets.action.remaining', 5],
    ['capacity below the allocation', spent, 'phase.budgets.action.capacity', 3],
    ['changed allocation', spent, 'phase.allocations.action.points', 3],
    ['changed die', spent, 'phase.allocations.movement.roll.rolls.0', 7],
    ['missing roll', spent, 'phase.allocations.movement.roll', null],
    ['combat clock', combatTurn, 'clock.elapsedRounds', 5],
    ['initiative total', combatTurn, 'initiative.entries.0.total', 99],
    ['initiative order', combatTurn, 'participants', slots(['x', 'y', 'z'])],
    ['suspended combat', suspendExploration(spent, 'x').state, 'exploration', combatTurn],
  ])('rejects an invalid %s', (_, state, path, value) => {
    const data = parsed(state);
    const keys = path.split('.');
    const last = keys.pop() ?? '';
    let target = data as Record<string, unknown>;
    for (const key of keys) target = target[key] as Record<string, unknown>;
    expect(target).toHaveProperty([last]);
    target[last] = value;
    expect(() => deserializeTurns(data)).toThrow(RangeError);
  });

  it.each([null, undefined, 'text', [], {}])('rejects %j', (data) => {
    expect(() => deserializeTurns(data)).toThrow(RangeError);
  });
});
