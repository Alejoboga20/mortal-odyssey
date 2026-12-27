import type { DiceSpec } from '../dice/index.js';
import { MAX_DIE_SIDES } from '../dice/index.js';
import { parseModifiers, parseStacking } from './modifiers.js';
import { parsePolicy } from './policy.js';
import type { SkillCheckSpecification } from './types.js';
import { MAX_CHECK_VALUE, readInteger, readObject, readText } from './validation.js';

/**
 * Validates a specification and returns a frozen copy, without fields it does not know. Accepts
 * unknown data, such as parsed JSON. The other functions already call it.
 *
 * @throws TypeError when the data is malformed, RangeError when a value is not allowed.
 */
export function parseSkillCheckSpecification(data: unknown): Required<SkillCheckSpecification> {
  const specification = readObject('A skill check specification', data);
  const dice = parseDice(specification.dice);
  const { stacking = 'additive' } = specification;
  return Object.freeze({
    checkId: readText('checkId', specification.checkId),
    dice,
    difficulty: readInteger(
      'Difficulty',
      specification.difficulty,
      -MAX_CHECK_VALUE,
      MAX_CHECK_VALUE,
    ),
    modifiers: parseModifiers(specification.modifiers),
    stacking: parseStacking(stacking),
    policy: parsePolicy(specification.policy, dice.sides),
  });
}

function parseDice(data: unknown): DiceSpec {
  const { count, sides, modifier = 0 } = readObject('Check dice', data);
  if (count !== 1) {
    throw new RangeError(`A check rolls exactly one die, got ${String(count)}`);
  }
  if (modifier !== 0) {
    throw new RangeError('Check dice cannot have a modifier. Add it to the modifiers of the check');
  }
  // One side would leave nothing to chance.
  return Object.freeze({ count, sides: readInteger('Check die sides', sides, 2, MAX_DIE_SIDES) });
}
