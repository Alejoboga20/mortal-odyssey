import { type DiceRollResult, rollDie } from '../dice/index.js';
import type { RandomSource } from '../random/index.js';
import { aggregateCheckModifiers } from './modifiers.js';
import { classify } from './policy.js';
import { parseSkillCheckSpecification } from './specification.js';
import type { SkillCheckResult, SkillCheckSpecification } from './types.js';
import { readInteger } from './validation.js';

/**
 * Rolls the die and classifies the result. Draws one integer. Changes nothing but the generator:
 * costs and consequences belong to the caller.
 *
 * @throws TypeError or RangeError when the specification is invalid, before drawing anything.
 */
export function resolveSkillCheck(
  random: RandomSource,
  specification: SkillCheckSpecification,
): SkillCheckResult {
  const valid = parseSkillCheckSpecification(specification);
  return evaluateSkillCheck(valid, rollDie(random, valid.dice.sides));
}

/**
 * Classifies a natural roll that already happened, as `resolveSkillCheck` would. For records, tests
 * and tools. Never pass a roll sent by a client: the authority must make its own.
 *
 * @throws TypeError or RangeError when the specification is invalid or the die has no such face.
 */
export function evaluateSkillCheck(
  specification: SkillCheckSpecification,
  recordedRoll: number,
): SkillCheckResult {
  const { checkId, dice, difficulty, modifiers, stacking, policy } =
    parseSkillCheckSpecification(specification);
  const naturalRoll = readInteger('The natural roll', recordedRoll, 1, dice.sides);
  const breakdown = aggregateCheckModifiers(modifiers, stacking);
  const total = naturalRoll + breakdown.total;
  const margin = total - difficulty;
  return Object.freeze({
    checkId,
    dice: toDiceRollResult(dice.sides, naturalRoll),
    naturalRoll,
    modifiers: breakdown,
    total,
    difficulty,
    margin,
    ...classify(policy, naturalRoll, margin),
    policy,
  });
}

function toDiceRollResult(sides: number, roll: number): DiceRollResult {
  return Object.freeze({
    count: 1,
    sides,
    rolls: Object.freeze([roll]),
    subtotal: roll,
    modifier: 0,
    total: roll,
  });
}
