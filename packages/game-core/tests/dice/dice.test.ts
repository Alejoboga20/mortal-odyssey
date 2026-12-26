import { describe, expect, it } from 'vitest';

import {
  createRandom,
  highestOf,
  keepHighest,
  keepLowest,
  lowestOf,
  MAX_DICE_COUNT,
  MAX_DICE_MODIFIER,
  MAX_DIE_SIDES,
  parseDiceNotation,
  rollDice,
  rollDie,
  sumOf,
} from '../../src/index.js';

describe('rollDie', () => {
  it.each([4, 6, 8, 10, 12, 20, 100])('rolls every side of a D%i and nothing else', (sides) => {
    const random = createRandom(`d${sides}`);
    const seen = new Set(Array.from({ length: sides * 50 }, () => rollDie(random, sides)));
    expect([...seen].sort((a, b) => a - b)).toEqual(
      Array.from({ length: sides }, (_, index) => index + 1),
    );
  });

  it.each([0, -6, 2.5, Number.NaN, Infinity, MAX_DIE_SIDES + 1])('rejects %d sides', (sides) => {
    expect(() => rollDie(createRandom('seed'), sides)).toThrow(RangeError);
  });
});

describe('rollDice', () => {
  it.each([0, 2, -5])('keeps every die and applies modifier %i once', (modifier) => {
    const result = rollDice(createRandom('seed'), { count: 5, sides: 8, modifier });
    const random = createRandom('seed');
    const rolls = Array.from({ length: 5 }, () => rollDie(random, 8));
    const subtotal = rolls.reduce((total, roll) => total + roll, 0);
    expect(result).toEqual({
      count: 5,
      sides: 8,
      rolls,
      subtotal,
      modifier,
      total: subtotal + modifier,
    });
  });

  it('uses no modifier by default and can give a negative total', () => {
    expect(rollDice(createRandom('seed'), { count: 1, sides: 1 }).modifier).toBe(0);
    expect(rollDice(createRandom('seed'), { count: 1, sides: 1, modifier: -3 }).total).toBe(-2);
  });

  it('returns frozen data that survives JSON', () => {
    const result = rollDice(createRandom('seed'), { count: 2, sides: 6 });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.rolls)).toBe(true);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it('accepts its upper limits', () => {
    const result = rollDice(createRandom('seed'), {
      count: MAX_DICE_COUNT,
      sides: MAX_DIE_SIDES,
      modifier: MAX_DICE_MODIFIER,
    });
    expect(result.rolls).toHaveLength(MAX_DICE_COUNT);
    expect(result.total).toBe(sumOf(result.rolls) + MAX_DICE_MODIFIER);
  });

  it.each([
    { count: 0, sides: 6 },
    { count: 1.5, sides: 6 },
    { count: MAX_DICE_COUNT + 1, sides: 6 },
    { count: 1, sides: 0 },
    { count: 1, sides: MAX_DIE_SIDES + 1 },
    { count: 1, sides: 6, modifier: 0.5 },
    { count: 1, sides: 6, modifier: MAX_DICE_MODIFIER + 1 },
    { count: 1, sides: 6, modifier: -MAX_DICE_MODIFIER - 1 },
  ])('rejects %j without drawing', (spec) => {
    const random = createRandom('seed');
    const before = random.serialize();
    expect(() => rollDice(random, spec)).toThrow(RangeError);
    expect(random.serialize()).toEqual(before);
  });
});

describe('parseDiceNotation', () => {
  it.each([
    ['d20', { count: 1, sides: 20, modifier: 0 }],
    ['1d20', { count: 1, sides: 20, modifier: 0 }],
    ['2D6', { count: 2, sides: 6, modifier: 0 }],
    ['3d8+2', { count: 3, sides: 8, modifier: 2 }],
    ['2d10-1', { count: 2, sides: 10, modifier: -1 }],
    ['d6-0', { count: 1, sides: 6, modifier: 0 }],
  ])('parses %s', (notation, spec) => {
    expect(parseDiceNotation(notation)).toEqual(spec);
  });

  it.each(['', 'd', '6', '2d', 'd6+', 'd6 + 1', ' d6', 'd6\n', '-1d6', '1.5d6', 'd6+1+1', '4d6!'])(
    'rejects %j',
    (notation) => {
      expect(() => parseDiceNotation(notation)).toThrow(SyntaxError);
    },
  );

  it.each(['0d6', 'd0', '1001d6', 'd1000001', 'd6+1000001', `${'9'.repeat(400)}d6`])(
    'rejects numbers outside the limits in %s',
    (notation) => {
      expect(() => parseDiceNotation(notation)).toThrow(RangeError);
    },
  );
});

describe('selection', () => {
  const values = [3, 6, 1, 6, 2];

  it('finds the highest, the lowest and the sum', () => {
    expect([highestOf(values), lowestOf(values), sumOf(values)]).toEqual([6, 1, 18]);
    expect(sumOf([])).toBe(0);
  });

  it('keeps values in their original order without changing the input', () => {
    const frozen = Object.freeze([...values]);
    expect(keepHighest(frozen, 3)).toEqual([3, 6, 6]);
    expect(keepLowest(frozen, 3)).toEqual([3, 1, 2]);
    expect(keepHighest(frozen, 0)).toEqual([]);
    expect(keepLowest(frozen, 5)).toEqual(values);
  });

  it.each([-1, 6, 1.5, Number.NaN])('rejects keeping %d of five values', (count) => {
    expect(() => keepHighest(values, count)).toThrow(RangeError);
    expect(() => keepLowest(values, count)).toThrow(RangeError);
  });

  it('rejects empty collections and values that are not finite', () => {
    expect(() => highestOf([])).toThrow(RangeError);
    expect(() => lowestOf([])).toThrow(RangeError);
    for (const select of [highestOf, lowestOf, sumOf]) {
      expect(() => select([1, Number.NaN])).toThrow(RangeError);
    }
  });
});
