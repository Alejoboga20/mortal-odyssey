import {
  createRandom,
  restoreRandom,
  rollDice,
  type DiceRollResult,
  type DiceSpec,
  type SerializedRandomState,
} from '@mortal-odyssey/game-core';

/** Common dice. The engine accepts any number of sides. */
export const DICE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
/** What the panel can roll. */
export interface SandboxDiceSpec extends DiceSpec {
  readonly sides: (typeof DICE_SIDES)[number];
  readonly modifier: number;
}
export const DEFAULT_SEED = 'board sandbox';
const HISTORY_LENGTH = 20;

export interface DiceRecord {
  /** Counts from 1 after every reset. */
  readonly number: number;
  readonly result: DiceRollResult;
  readonly isMovementRoll: boolean;
}

/**
 * Diagnostic randomness, apart from any that a game will use. Showing the generator's state is only
 * acceptable here: it reveals every future result.
 */
export interface DiceSession {
  readonly seed: string;
  readonly random: SerializedRandomState;
  /** The latest rolls, newest first. */
  readonly history: readonly DiceRecord[];
}

/** @throws RangeError when game-core does not accept the seed. */
export function startDice(seed: string): DiceSession {
  return { seed, random: createRandom(seed).serialize(), history: [] };
}

export function roll(session: DiceSession, spec: DiceSpec, isMovementRoll = false): DiceSession {
  const random = restoreRandom(session.random);
  const result = rollDice(random, spec);
  const number = (session.history[0]?.number ?? 0) + 1;
  return {
    ...session,
    random: random.serialize(),
    history: [{ number, result, isMovementRoll }, ...session.history].slice(0, HISTORY_LENGTH),
  };
}

/**
 * The only link between dice and movement, for demonstration: the total is the budget. Not the game's
 * movement formula. A negative total, which no budget can be, counts as 0.
 */
export const budgetFromRoll = ({ total }: DiceRollResult): number => Math.max(0, total);
