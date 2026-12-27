import { describe, expect, it } from 'vitest';

import {
  activeTurn,
  allocateFixedPoints,
  allocateRolledPoints,
  canAffordPoints,
  changeBudgets,
  createRandom,
  createTurnBudgets,
  endTurn,
  grantPoints,
  MAX_TURN_POINTS,
  payPoints,
  restorePoints,
  rollDice,
  setEligibility,
  spendPoints,
} from '../../src/index.js';
import { done, newRound, start, startedTurn } from './helpers.js';

const INVALID = [-1, 0.5, Number.NaN, Infinity, MAX_TURN_POINTS + 1, '1' as unknown as number];
const budgets = createTurnBudgets({ movement: 5, action: 2 });

describe('budgets', () => {
  it('begin full', () => {
    expect(budgets).toEqual({
      movement: { capacity: 5, remaining: 5 },
      action: { capacity: 2, remaining: 2 },
    });
  });

  it('pay only from their own points', () => {
    const paid = payPoints(budgets, { movement: 3 });
    expect(paid).toMatchObject({
      ok: true,
      budgets: { movement: { capacity: 5, remaining: 2 }, action: { remaining: 2 } },
    });
    // Spare movement never pays for actions, nor the other way round.
    expect(canAffordPoints(budgets, { action: 3 })).toBe(false);
    expect(canAffordPoints(createTurnBudgets({ movement: 0, action: 9 }), { movement: 1 })).toBe(
      false,
    );
  });

  it('pay a combined cost completely or not at all', () => {
    expect(payPoints(budgets, { movement: 5, action: 2 })).toMatchObject({
      budgets: { movement: { remaining: 0 }, action: { remaining: 0 } },
    });
    expect(payPoints(budgets, { movement: 1, action: 3 })).toEqual({
      ok: false,
      reason: 'insufficient-points',
      missing: { movement: 0, action: 1 },
    });
    expect(budgets.movement.remaining).toBe(5);
  });

  it('are restored up to the capacity, and granted beyond it', () => {
    const paid = payPoints(budgets, { movement: 4 });
    if (!paid.ok) throw new Error(paid.reason);
    expect(restorePoints(paid.budgets, { movement: 2, action: 9 })).toEqual({
      movement: { capacity: 5, remaining: 3 },
      action: { capacity: 2, remaining: 2 },
    });
    expect(restorePoints(paid.budgets, { movement: 99 }).movement.remaining).toBe(5);
    expect(grantPoints(paid.budgets, { movement: 2 }).movement).toEqual({
      capacity: 7,
      remaining: 3,
    });
  });

  it.each(INVALID)('reject %s as a number of points', (points) => {
    expect(() => createTurnBudgets({ movement: points, action: 0 })).toThrow(RangeError);
    expect(() => payPoints(budgets, { action: points })).toThrow(RangeError);
    expect(() => restorePoints(budgets, { movement: points })).toThrow(RangeError);
    expect(() => grantPoints(budgets, { action: points })).toThrow(RangeError);
  });
});

describe('allocation', () => {
  const policy = { id: 'fixed', points: 3 };
  const modifier = (amount: number) => ({ source: 'test', amount });

  it('adds modifiers and reports them', () => {
    expect(allocateFixedPoints(policy, { modifiers: [modifier(2), modifier(-1)] })).toEqual({
      policyId: 'fixed',
      roll: null,
      base: 3,
      modifiers: [modifier(2), modifier(-1)],
      limits: {},
      restrictions: [],
      points: 4,
    });
  });

  it('is never negative, and has no other minimum unless configured', () => {
    expect(allocateFixedPoints(policy, { modifiers: [modifier(-9)] }).points).toBe(0);
    const limited = { ...policy, limits: { minimum: 1, maximum: 4 } };
    expect(allocateFixedPoints(limited, { modifiers: [modifier(-9)] }).points).toBe(1);
    expect(allocateFixedPoints(limited, { modifiers: [modifier(9)] }).points).toBe(4);
  });

  it('applies restrictions last, even below the minimum', () => {
    const limited = { ...policy, limits: { minimum: 2 } };
    const restrictions = [
      { source: 'slow', maximum: 1 },
      { source: 'stuck', maximum: 0 },
    ];
    expect(allocateFixedPoints(limited, { restrictions }).points).toBe(0);
  });

  it('uses the dice engine, once', () => {
    const dice = { count: 3, sides: 6, modifier: 1 };
    const [random, expected] = [createRandom('move'), createRandom('move')];
    const allocation = allocateRolledPoints({ id: 'dice', dice }, {}, random);
    const roll = rollDice(expected, dice);
    expect(allocation).toMatchObject({ roll, base: roll.total, points: roll.total });
    expect(random.serialize()).toEqual(expected.serialize());
  });

  it('draws nothing when an argument is invalid', () => {
    const random = createRandom('move');
    const before = random.serialize();
    const dice = { count: 1, sides: 6 };
    const attempts = [
      () => allocateRolledPoints({ id: '', dice }, {}, random),
      () => allocateRolledPoints({ id: 'a', dice: { count: 0, sides: 6 } }, {}, random),
      () => allocateRolledPoints({ id: 'a', dice, limits: { minimum: 3, maximum: 2 } }, {}, random),
      () => allocateRolledPoints({ id: 'a', dice }, { modifiers: [modifier(0.5)] }, random),
      () =>
        allocateRolledPoints(
          { id: 'a', dice },
          { restrictions: [{ source: 'x', maximum: -1 }] },
          random,
        ),
    ];
    for (const attempt of attempts) expect(attempt).toThrow(RangeError);
    expect(random.serialize()).toEqual(before);
  });
});

describe('spending in a turn', () => {
  const state = startedTurn();
  const movement = activeTurn(state)?.budgets.movement.remaining ?? 0;

  it('changes the budgets of the turn and reports each kind', () => {
    const spent = done(spendPoints(state, 'ana', { movement: 2, action: 1 }));
    expect(activeTurn(spent.state)?.budgets).toEqual({
      movement: { capacity: movement, remaining: movement - 2 },
      action: { capacity: 4, remaining: 3 },
    });
    const at = { context: 'exploration', round: 1, participantId: 'ana' };
    expect(spent.events).toEqual([
      { type: 'movement-points-spent', ...at, amount: 2, remaining: movement - 2 },
      { type: 'action-points-spent', ...at, amount: 1, remaining: 3 },
    ]);
    expect(done(spendPoints(state, 'ana', {})).events).toEqual([]);
  });

  it('is rejected as a whole, without touching the state', () => {
    const before = JSON.stringify(state);
    expect(spendPoints(state, 'ana', { movement: 1, action: 5 })).toEqual({
      ok: false,
      reason: 'insufficient-points',
      missing: { movement: 0, action: 1 },
    });
    for (const cost of INVALID) {
      expect(() => spendPoints(state, 'ana', { movement: 1, action: cost })).toThrow(RangeError);
    }
    expect(JSON.stringify(state)).toBe(before);
  });

  it('needs the active participant, a started turn and eligibility', () => {
    const cost = { action: 1 };
    expect(spendPoints(state, 'bruno', cost)).toEqual({
      ok: false,
      reason: 'not-current-participant',
    });
    expect(spendPoints(newRound(), 'ana', cost)).toEqual({ ok: false, reason: 'turn-not-started' });
    const down = done(setEligibility(state, [{ participantId: 'ana', eligible: false }])).state;
    expect(spendPoints(down, 'ana', cost)).toEqual({
      ok: false,
      reason: 'participant-not-eligible',
    });
  });

  it('exchanges points only through an explicit change', () => {
    const change = { reason: 'exchange', cost: { action: 1 }, grant: { movement: 2 } };
    const changed = done(changeBudgets(state, 'ana', change));
    const after = {
      movement: { capacity: movement + 2, remaining: movement + 2 },
      action: { capacity: 4, remaining: 3 },
    };
    expect(activeTurn(changed.state)?.budgets).toEqual(after);
    expect(changed.events).toMatchObject([
      { type: 'action-points-spent', amount: 1 },
      { type: 'budgets-changed', reason: 'exchange', after },
    ]);
    expect(changeBudgets(state, 'ana', { ...change, cost: { action: 5 } })).toMatchObject({
      ok: false,
      reason: 'insufficient-points',
    });
    expect(() => changeBudgets(state, 'ana', { reason: '' })).toThrow(RangeError);
  });

  it('restores spent points on request', () => {
    const spent = done(spendPoints(state, 'ana', { action: 3 })).state;
    const restored = done(
      changeBudgets(spent, 'ana', { reason: 'rest', restore: { action: 2 } }),
    ).state;
    expect(activeTurn(restored)?.budgets.action).toEqual({ capacity: 4, remaining: 3 });
  });

  it('gives the next turn budgets of its own, without what was left', () => {
    const granted = done(changeBudgets(state, 'ana', { reason: 'x', grant: { action: 9 } })).state;
    const ended = done(endTurn(granted, 'ana'));
    expect(ended.events[0]).toMatchObject({
      type: 'turn-ended',
      budgets: { action: { remaining: 13 } },
    });
    expect(activeTurn(ended.state)).toBeUndefined();
    const next = done(start(ended.state, 'bruno')).state;
    expect(activeTurn(next)?.budgets.action).toEqual({ capacity: 4, remaining: 4 });
  });
});
