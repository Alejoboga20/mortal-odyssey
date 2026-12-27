import { createRandom, rollDice } from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { budgetFromRoll, DICE_SIDES, roll, startDice } from './sandbox-dice.ts';

describe('dice session', () => {
  it('rolls what game-core rolls, for every kind of dice', () => {
    const random = createRandom('seed');
    let session = startDice('seed');
    for (const sides of DICE_SIDES) {
      const spec = { count: 3, sides, modifier: -1 };
      session = roll(session, spec);
      expect(session.history[0]?.result).toEqual(rollDice(random, spec));
    }
    expect(session.random).toEqual(random.serialize());
  });

  it('repeats a sequence from the seed, and leaves earlier states alone', () => {
    const begin = startDice('seed');
    const play = () => roll(roll(begin, { count: 2, sides: 6 }), { count: 1, sides: 20 }, true);
    expect(play()).toEqual(play());
    expect(begin.history).toEqual([]);
    expect(play().history.map(({ number, isMovementRoll }) => [number, isMovementRoll])).toEqual([
      [2, true],
      [1, false],
    ]);
  });

  it('keeps the latest rolls and their numbers', () => {
    let session = startDice('seed');
    for (let count = 0; count < 25; count += 1) session = roll(session, { count: 1, sides: 6 });
    expect(session.history).toHaveLength(20);
    expect(session.history[0]?.number).toBe(25);
  });
});

it('turns a roll into a budget that is never negative', () => {
  const result = { count: 1, sides: 6, rolls: [2], subtotal: 2, modifier: 1, total: 3 };
  expect(budgetFromRoll(result)).toBe(3);
  expect(budgetFromRoll({ ...result, modifier: -5, total: -3 })).toBe(0);
});
