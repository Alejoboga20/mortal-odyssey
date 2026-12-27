import type { RandomSource } from '../random/index.js';
import {
  allocateFixedPoints,
  allocateRolledPoints,
  type FixedPointPolicy,
  type PointAdjustments,
  type RolledPointPolicy,
} from './allocation.js';
import { fail, startTurn } from './sequence.js';
import {
  TURN_DATA_VERSION,
  type ExplorationTurns,
  type SuspendedExploration,
  type TurnParticipantId,
  type TurnSlot,
  type TurnSuccess,
  type TurnTransition,
} from './types.js';
import { assertParticipantIds, checkedInteger, checkedText } from './validation.js';

/** Confirmed by the game design: always four characters, however many people play. */
export const EXPLORATION_PARTY_SIZE = 4;

export interface ExplorationTurnConfig {
  readonly movement: RolledPointPolicy;
  readonly action: FixedPointPolicy;
}

/** What starts a turn. Modifiers and restrictions come resolved from other systems. */
export interface StartTurnInput<Config> {
  readonly participantId: TurnParticipantId;
  readonly config: Config;
  readonly movement?: PointAdjustments;
  readonly action?: PointAdjustments;
}

/**
 * The turns of a party, before its first round. The given order is the turn order.
 *
 * @throws RangeError unless there are exactly four different characters.
 */
export function createExplorationTurns(party: readonly TurnSlot[]): ExplorationTurns {
  if (party.length !== EXPLORATION_PARTY_SIZE) {
    throw new RangeError(
      `A party has exactly ${EXPLORATION_PARTY_SIZE} characters, got ${party.length}`,
    );
  }
  assertParticipantIds(party.map(({ participantId }) => participantId));
  return {
    version: TURN_DATA_VERSION,
    context: 'exploration',
    participants: party.map(({ participantId, eligible }) => ({ participantId, eligible })),
    round: 0,
    phase: { status: 'between-rounds' },
    clock: { kind: 'world', elapsedRounds: 0 },
  };
}

/**
 * Starts the turn that is awaited and rolls its movement, once. A rejected command draws nothing.
 *
 * @throws RangeError when the configuration or an adjustment is invalid, before drawing anything.
 */
export function startExplorationTurn(
  state: ExplorationTurns,
  { participantId, config, movement = {}, action = {} }: StartTurnInput<ExplorationTurnConfig>,
  random: RandomSource,
): TurnTransition<ExplorationTurns> {
  return startTurn(state, participantId, () => {
    // Before the roll, because it can throw.
    const actionPoints = allocateFixedPoints(config.action, action);
    return {
      movement: allocateRolledPoints(config.movement, movement, random),
      action: actionPoints,
    };
  });
}

/**
 * Replaces the turn order between rounds, for an ordering policy that is not the initial order.
 *
 * @throws RangeError unless the order contains every participant exactly once.
 */
export function reorderExploration(
  state: ExplorationTurns,
  order: readonly TurnParticipantId[],
): TurnTransition<ExplorationTurns> {
  assertParticipantIds(order);
  const participants = order.flatMap(
    (id) => state.participants.find(({ participantId }) => participantId === id) ?? [],
  );
  if (participants.length !== order.length || order.length !== state.participants.length) {
    throw new RangeError('The order must contain every participant exactly once');
  }
  if (state.phase.status !== 'between-rounds') return fail('round-in-progress');
  return {
    ok: true,
    state: { ...state, participants },
    events: [{ type: 'turn-order-changed', context: 'exploration', order: [...order] }],
  };
}

/**
 * Lets world time pass without exploration rounds, for example after a combat. Nothing calls it
 * implicitly: how much time something takes is the caller's decision. The round does not change.
 *
 * @throws RangeError unless `rounds` is a positive integer and there is a reason.
 */
export function advanceWorldClock(
  state: ExplorationTurns,
  rounds: number,
  reason: string,
): TurnSuccess<ExplorationTurns> {
  checkedText('reason', reason);
  const from = state.clock.elapsedRounds;
  const to = from + checkedInteger('number of rounds', rounds, 1);
  return {
    ok: true,
    state: { ...state, clock: { kind: 'world', elapsedRounds: to } },
    events: [{ type: 'clock-advanced', clock: 'world', from, to, reason }],
  };
}

/** Puts exploration on hold in any phase, exactly as it is. @throws RangeError without a reason. */
export function suspendExploration(
  exploration: ExplorationTurns,
  reason: string,
): TurnSuccess<SuspendedExploration> {
  checkedText('reason', reason);
  return {
    ok: true,
    state: { context: 'suspended-exploration', reason, exploration },
    events: [{ type: 'context-suspended', context: 'exploration', reason }],
  };
}

/** Continues where `suspendExploration` was called. No budget, roll or clock changes. */
export function resumeExploration({
  reason,
  exploration,
}: SuspendedExploration): TurnSuccess<ExplorationTurns> {
  return {
    ok: true,
    state: exploration,
    events: [{ type: 'context-resumed', context: 'exploration', reason }],
  };
}
