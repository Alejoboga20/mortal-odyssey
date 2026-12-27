import {
  checkedAmounts,
  grantPoints,
  payPoints,
  restorePoints,
  type PointAmounts,
  type TurnBudgets,
} from './budgets.js';
import type { TurnEvent } from './events.js';
import type {
  ActiveTurn,
  RunningTurns,
  TurnFailure,
  TurnParticipantId,
  TurnSlot,
  TurnTransition,
} from './types.js';
import { assertParticipantIds, checkedText } from './validation.js';

/** Whose turn it is, whether or not it has started. Undefined between rounds. */
export function currentParticipant({ phase }: RunningTurns): TurnParticipantId | undefined {
  return phase.status === 'between-rounds' ? undefined : phase.participantId;
}

/** The turn that has started, with its budgets. Undefined when there is none. */
export function activeTurn({ phase }: RunningTurns): ActiveTurn | undefined {
  return phase.status === 'turn-active' ? phase : undefined;
}

/** Begins the next round, at its first eligible participant. */
export function beginRound<State extends RunningTurns>(state: State): TurnTransition<State> {
  if (state.phase.status !== 'between-rounds') return fail('round-in-progress');
  const first = state.participants.find(({ eligible }) => eligible);
  if (!first) return fail('no-eligible-participants');
  const round = state.round + 1;
  return {
    ok: true,
    state: {
      ...state,
      round,
      phase: { status: 'awaiting-turn', participantId: first.participantId },
    },
    events: [{ type: 'round-started', context: state.context, round }],
  };
}

/** Ends a turn that has started. The next eligible participant follows, or the round is complete. */
export function endTurn<State extends RunningTurns>(
  state: State,
  participantId: TurnParticipantId,
): TurnTransition<State> {
  const found = findActiveTurn(state, participantId);
  if (!found.ok) return found;
  const ended: TurnEvent = {
    type: 'turn-ended',
    ...inTurn(state, participantId),
    budgets: found.turn.budgets,
  };
  return passTurn(state, participantId, [ended]);
}

/**
 * Pays a cost from the budgets of the active turn: all of it, or nothing.
 *
 * @throws RangeError when the cost is not made of integers that are not negative.
 */
export function spendPoints<State extends RunningTurns>(
  state: State,
  participantId: TurnParticipantId,
  cost: Partial<PointAmounts>,
): TurnTransition<State> {
  const found = findSpendingTurn(state, participantId);
  if (!found.ok) return found;
  const paid = payPoints(found.turn.budgets, cost);
  if (!paid.ok) return paid;
  return {
    ok: true,
    state: withBudgets(state, found.turn, paid.budgets),
    events: spentEvents(state, participantId, cost, paid.budgets),
  };
}

export interface BudgetChange {
  /** Why the change is allowed, for the event. The engine attaches no meaning to it. */
  readonly reason: string;
  /** Paid first. Without enough points nothing changes. */
  readonly cost?: Partial<PointAmounts>;
  /** Gives back spent points, up to the capacity. */
  readonly restore?: Partial<PointAmounts>;
  /** Adds points and capacity, until the turn ends. */
  readonly grant?: Partial<PointAmounts>;
}

/**
 * The only way to add points to an active turn, or to exchange one kind for the other. Whether a
 * rule allows it is up to the caller.
 *
 * @throws RangeError when the reason is empty or an amount is invalid.
 */
export function changeBudgets<State extends RunningTurns>(
  state: State,
  participantId: TurnParticipantId,
  { reason, cost = {}, restore = {}, grant = {} }: BudgetChange,
): TurnTransition<State> {
  checkedText('reason', reason);
  const found = findSpendingTurn(state, participantId);
  if (!found.ok) return found;
  const before = found.turn.budgets;
  const paid = payPoints(before, cost);
  if (!paid.ok) return paid;
  const after = grantPoints(restorePoints(paid.budgets, restore), grant);
  return {
    ok: true,
    state: withBudgets(state, found.turn, after),
    events: [
      ...spentEvents(state, participantId, cost, paid.budgets),
      { type: 'budgets-changed', ...inTurn(state, participantId), reason, before, after },
    ],
  };
}

/**
 * Changes who can take turns, all at once. Places in the order never change.
 *
 * - Someone who becomes eligible acts in this round only if their place has not been passed.
 * - If the participant whose turn has not started loses eligibility, the turn passes on, which can
 *   complete the round.
 * - If the active participant does, the turn stays open without being able to spend: call `endTurn`.
 *
 * @throws RangeError when a participant is listed twice.
 */
export function setEligibility<State extends RunningTurns>(
  state: State,
  changes: readonly TurnSlot[],
): TurnTransition<State> {
  assertParticipantIds(changes.map(({ participantId }) => participantId));
  const known = new Set(state.participants.map(({ participantId }) => participantId));
  if (changes.some(({ participantId }) => !known.has(participantId))) {
    return fail('unknown-participant');
  }

  const events: TurnEvent[] = [];
  const participants = state.participants.map((slot) => {
    const change = changes.find(({ participantId }) => participantId === slot.participantId);
    if (!change || change.eligible === slot.eligible) return slot;
    const { participantId, eligible } = change;
    events.push({ type: 'eligibility-changed', ...inTurn(state, participantId), eligible });
    return { participantId, eligible };
  });
  if (events.length === 0) return { ok: true, state, events };

  const next = { ...state, participants };
  const { phase } = state;
  return phase.status === 'awaiting-turn' && !isEligible(next, phase.participantId)
    ? passTurn(next, phase.participantId, events)
    : { ok: true, state: next, events };
}

/** Internal. Starts the turn that is awaited, with what `allocate` returns. */
export function startTurn<State extends RunningTurns>(
  state: State,
  participantId: TurnParticipantId,
  /** Only called when the turn can start, so that a rejected command draws no random numbers. */
  allocate: () => ActiveTurn['allocations'],
): TurnTransition<State> {
  const { phase } = state;
  if (phase.status === 'between-rounds') return fail('no-round-in-progress');
  if (phase.participantId !== participantId) return fail('not-current-participant');
  if (phase.status === 'turn-active') return fail('turn-already-started');
  const allocations = allocate();
  const { movement, action } = allocations;
  const turn: ActiveTurn = {
    status: 'turn-active',
    participantId,
    budgets: {
      movement: { capacity: movement.points, remaining: movement.points },
      action: { capacity: action.points, remaining: action.points },
    },
    allocations,
  };
  return {
    ok: true,
    state: { ...state, phase: turn },
    events: [{ type: 'turn-started', ...inTurn(state, participantId), movement, action }],
  };
}

export function fail(reason: Exclude<TurnFailure['reason'], 'insufficient-points'>): TurnFailure {
  return { ok: false, reason };
}

/** Moves on to the next eligible place after this participant's. Without one the round is complete. */
function passTurn<State extends RunningTurns>(
  state: State,
  participantId: TurnParticipantId,
  events: readonly TurnEvent[],
): TurnTransition<State> {
  const { context, participants, round, clock } = state;
  const place = participants.findIndex((slot) => slot.participantId === participantId);
  const next = participants.slice(place + 1).find(({ eligible }) => eligible);
  if (next) {
    return {
      ok: true,
      state: { ...state, phase: { status: 'awaiting-turn', participantId: next.participantId } },
      events,
    };
  }
  const from = clock.elapsedRounds;
  const to = from + 1;
  return {
    ok: true,
    state: {
      ...state,
      phase: { status: 'between-rounds' },
      clock: { ...clock, elapsedRounds: to },
    },
    events: [
      ...events,
      { type: 'round-completed', context, round },
      { type: 'clock-advanced', clock: clock.kind, from, to, reason: 'round-completed' },
    ],
  };
}

type FoundTurn = { readonly ok: true; readonly turn: ActiveTurn } | TurnFailure;

function findActiveTurn({ phase }: RunningTurns, participantId: TurnParticipantId): FoundTurn {
  if (phase.status === 'between-rounds') return fail('no-round-in-progress');
  if (phase.participantId !== participantId) return fail('not-current-participant');
  if (phase.status === 'awaiting-turn') return fail('turn-not-started');
  return { ok: true, turn: phase };
}

function findSpendingTurn(state: RunningTurns, participantId: TurnParticipantId): FoundTurn {
  const found = findActiveTurn(state, participantId);
  return found.ok && !isEligible(state, participantId) ? fail('participant-not-eligible') : found;
}

function isEligible({ participants }: RunningTurns, id: TurnParticipantId): boolean {
  return participants.some(({ participantId, eligible }) => participantId === id && eligible);
}

function inTurn({ context, round }: RunningTurns, participantId: TurnParticipantId) {
  return { context, round, participantId };
}

function withBudgets<State extends RunningTurns>(
  state: State,
  turn: ActiveTurn,
  budgets: TurnBudgets,
): State {
  return { ...state, phase: { ...turn, budgets } };
}

function spentEvents(
  state: RunningTurns,
  participantId: TurnParticipantId,
  cost: Partial<PointAmounts>,
  { movement, action }: TurnBudgets,
): TurnEvent[] {
  const amounts = checkedAmounts(cost);
  const at = inTurn(state, participantId);
  const events: TurnEvent[] = [];
  if (amounts.movement > 0) {
    events.push({
      type: 'movement-points-spent',
      ...at,
      amount: amounts.movement,
      remaining: movement.remaining,
    });
  }
  if (amounts.action > 0) {
    events.push({
      type: 'action-points-spent',
      ...at,
      amount: amounts.action,
      remaining: action.remaining,
    });
  }
  return events;
}
