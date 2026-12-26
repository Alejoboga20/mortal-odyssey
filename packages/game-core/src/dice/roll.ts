import type { RandomSource } from '../random/index.js';
import { sumOf } from './selection.js';
import type { DiceRollResult, DiceSpec } from './types.js';

// Technical limits that keep mistakes and untrusted input cheap. They are not game rules.
export const MAX_DICE_COUNT = 1_000;
export const MAX_DIE_SIDES = 1_000_000;
export const MAX_DICE_MODIFIER = 1_000_000;

/**
 * One die: a uniform integer from 1 to `sides`.
 *
 * @throws RangeError unless sides is an integer from 1 to `MAX_DIE_SIDES`.
 */
export function rollDie(random: RandomSource, sides: number): number {
  assertInteger('sides', sides, 1, MAX_DIE_SIDES);
  return random.nextInt(1, sides);
}

/**
 * Rolls `count` dice and adds the modifier to their sum. Draws one integer per die, in order.
 *
 * @throws RangeError when the specification is outside its limits, before drawing anything.
 */
export function rollDice(random: RandomSource, spec: DiceSpec): DiceRollResult {
  assertDiceSpec(spec);
  const { count, sides, modifier = 0 } = spec;
  const rolls = Array.from({ length: count }, () => random.nextInt(1, sides));
  const subtotal = sumOf(rolls);
  return Object.freeze({
    count,
    sides,
    rolls: Object.freeze(rolls),
    subtotal,
    modifier,
    total: subtotal + modifier,
  });
}

/** @throws RangeError when the specification is outside its limits. */
export function assertDiceSpec({ count, sides, modifier = 0 }: DiceSpec): void {
  assertInteger('count', count, 1, MAX_DICE_COUNT);
  assertInteger('sides', sides, 1, MAX_DIE_SIDES);
  assertInteger('modifier', modifier, -MAX_DICE_MODIFIER, MAX_DICE_MODIFIER);
}

function assertInteger(name: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(
      `Dice ${name} must be an integer from ${min} to ${max}, got ${String(value)}`,
    );
  }
}
