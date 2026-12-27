import { rollDice, type DiceRollResult, type DiceSpec } from '../dice/index.js';
import type { RandomSource } from '../random/index.js';
import { checkedModifiers, totalOf, type TurnModifier } from './allocation.js';
import type { TurnParticipantId } from './types.js';
import { assertParticipantIds, checkedText } from './validation.js';

export interface InitiativePolicy {
  readonly id: string;
  /** Rolled once per participant. */
  readonly dice: DiceSpec;
}

export interface InitiativeParticipant {
  readonly participantId: TurnParticipantId;
  /** Everything added to the roll, already resolved: the modifier of an attribute is one of them. */
  readonly initiativeModifiers?: readonly TurnModifier[];
}

export interface InitiativeEntry {
  readonly participantId: TurnParticipantId;
  readonly roll: DiceRollResult;
  readonly modifiers: readonly TurnModifier[];
  /** The total of the roll plus the modifiers. */
  readonly total: number;
}

export interface InitiativeResult {
  readonly policyId: string;
  /** From first to last. */
  readonly entries: readonly InitiativeEntry[];
}

/**
 * Rolls once for each participant, in the given order, and sorts by descending total.
 * PROVISIONAL: ties keep the given order. The game design leaves them open.
 *
 * @throws RangeError when there are no participants or an argument is invalid, before drawing
 * anything.
 */
export function rollInitiative(
  participants: readonly InitiativeParticipant[],
  policy: InitiativePolicy,
  random: RandomSource,
): InitiativeResult {
  const policyId = checkedText('policy identifier', policy.id);
  if (participants.length === 0) throw new RangeError('Initiative needs at least one participant');
  assertParticipantIds(participants.map(({ participantId }) => participantId));
  const checked = participants.map(({ participantId, initiativeModifiers = [] }) => ({
    participantId,
    modifiers: checkedModifiers(initiativeModifiers),
  }));
  // The first roll checks the dice before it draws.
  const entries = checked.map(({ participantId, modifiers }): InitiativeEntry => {
    const roll = rollDice(random, policy.dice);
    return { participantId, roll, modifiers, total: roll.total + totalOf(modifiers) };
  });
  // Sorting is stable, which keeps the given order on ties.
  return { policyId, entries: entries.sort((a, b) => b.total - a.total) };
}
