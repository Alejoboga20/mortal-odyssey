import { assertDiceSpec } from './roll.js';
import type { DiceSpec } from './types.js';

const NOTATION = /^(\d+)?d(\d+)(?:([+-])(\d+))?$/i;

/**
 * Parses `[count]d<sides>[+modifier|-modifier]`, such as `d20`, `2d6` or `3d8+2`. Spaces are not
 * allowed and nothing else is supported.
 *
 * @throws SyntaxError when the text is not dice notation, RangeError when a number is outside the
 * limits of `DiceSpec`.
 */
export function parseDiceNotation(notation: string): Required<DiceSpec> {
  const match = NOTATION.exec(notation);
  if (!match) {
    throw new SyntaxError(
      `Invalid dice notation ${JSON.stringify(notation)}. Expected a form such as d20, 2d6 or 3d8+2`,
    );
  }
  const [, count = '1', sides, sign, amount = '0'] = match;
  const spec = {
    count: Number(count),
    sides: Number(sides),
    // Subtracting from zero avoids -0.
    modifier: sign === '-' ? 0 - Number(amount) : Number(amount),
  };
  assertDiceSpec(spec);
  return spec;
}
