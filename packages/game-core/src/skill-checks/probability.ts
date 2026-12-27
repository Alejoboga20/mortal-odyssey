import { aggregateCheckModifiers } from './modifiers.js';
import { classify, supportedOutcomes } from './policy.js';
import { parseSkillCheckSpecification } from './specification.js';
import type { CheckOutcome, CheckProbabilities, SkillCheckSpecification } from './types.js';

/**
 * The exact chance of each outcome. Classifies every face of the die with the rules that
 * `resolveSkillCheck` uses, and needs no generator.
 *
 * @throws TypeError or RangeError when the specification is invalid.
 */
export function calculateOutcomeProbabilities(
  specification: SkillCheckSpecification,
): CheckProbabilities {
  const { checkId, dice, difficulty, modifiers, stacking, policy } =
    parseSkillCheckSpecification(specification);
  const { sides } = dice;
  const modifier = aggregateCheckModifiers(modifiers, stacking).total;

  const rolls: Record<CheckOutcome, number> = {
    'critical-failure': 0,
    failure: 0,
    'partial-success': 0,
    success: 0,
    'critical-success': 0,
  };
  for (let naturalRoll = 1; naturalRoll <= sides; naturalRoll++) {
    rolls[classify(policy, naturalRoll, naturalRoll + modifier - difficulty).outcome]++;
  }

  return Object.freeze({
    checkId,
    supportedOutcomes: supportedOutcomes(policy),
    possibleRolls: sides,
    rollsByOutcome: Object.freeze(rolls),
    byOutcome: Object.freeze({
      'critical-failure': rolls['critical-failure'] / sides,
      failure: rolls.failure / sides,
      'partial-success': rolls['partial-success'] / sides,
      success: rolls.success / sides,
      'critical-success': rolls['critical-success'] / sides,
    }),
    // Counts are added before dividing, so that no rounding accumulates.
    fullSuccess: (rolls.success + rolls['critical-success']) / sides,
    partialSuccess: rolls['partial-success'] / sides,
    anyFailure: (rolls.failure + rolls['critical-failure']) / sides,
  });
}
