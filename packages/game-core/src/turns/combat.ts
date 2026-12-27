import type { RandomSource } from '../random/index.js';
import { allocateFixedPoints, type FixedPointPolicy } from './allocation.js';
import type { StartTurnInput } from './exploration.js';
import { rollInitiative, type InitiativeParticipant, type InitiativePolicy } from './initiative.js';
import { startTurn } from './sequence.js';
import {
  TURN_DATA_VERSION,
  type CombatTurns,
  type TurnSlot,
  type TurnSuccess,
  type TurnTransition,
} from './types.js';

/** Both budgets are fixed: a combat turn never rolls for movement. */
export interface CombatTurnConfig {
  readonly movement: FixedPointPolicy;
  readonly action: FixedPointPolicy;
}

export type CombatParticipant = TurnSlot & InitiativeParticipant;

/**
 * Rolls initiative once for every participant, eligible or not, and fixes the order for the whole
 * combat. Who takes part is the caller's decision.
 *
 * @throws RangeError when there are no participants or an argument is invalid, before drawing
 * anything.
 */
export function createCombatTurns(
  participants: readonly CombatParticipant[],
  policy: InitiativePolicy,
  random: RandomSource,
): TurnSuccess<CombatTurns> {
  const initiative = rollInitiative(participants, policy, random);
  const eligibility = new Map(
    participants.map(({ participantId, eligible }) => [participantId, eligible]),
  );
  return {
    ok: true,
    state: {
      version: TURN_DATA_VERSION,
      context: 'combat',
      participants: initiative.entries.map(({ participantId }) => ({
        participantId,
        eligible: eligibility.get(participantId) ?? false,
      })),
      round: 0,
      phase: { status: 'between-rounds' },
      clock: { kind: 'combat', elapsedRounds: 0 },
      initiative,
    },
    events: [{ type: 'initiative-resolved', context: 'combat', initiative }],
  };
}

/**
 * Starts the turn that is awaited, with fresh budgets.
 *
 * @throws RangeError when the configuration or an adjustment is invalid.
 */
export function startCombatTurn(
  state: CombatTurns,
  { participantId, config, movement, action }: StartTurnInput<CombatTurnConfig>,
): TurnTransition<CombatTurns> {
  return startTurn(state, participantId, () => ({
    movement: allocateFixedPoints(config.movement, movement),
    action: allocateFixedPoints(config.action, action),
  }));
}
