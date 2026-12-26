export interface DiceSpec {
  /** An integer from 1 to `MAX_DICE_COUNT`. */
  readonly count: number;
  /** An integer from 1 to `MAX_DIE_SIDES`. */
  readonly sides: number;
  /** Added once to the sum of the dice. An integer up to `MAX_DICE_MODIFIER` either way. Default 0. */
  readonly modifier?: number;
}

/** What was rolled, without any interpretation. Plain, frozen, JSON-compatible data. */
export interface DiceRollResult {
  readonly count: number;
  readonly sides: number;
  /** Each die, in the order rolled. */
  readonly rolls: readonly number[];
  /** The sum of the dice. */
  readonly subtotal: number;
  readonly modifier: number;
  /** `subtotal + modifier`. Can be zero or negative. */
  readonly total: number;
}
