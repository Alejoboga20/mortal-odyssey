import type { PointAllocation } from './allocation.js';
import type { PointAmounts, TurnBudgets } from './budgets.js';
import type { TurnEvent } from './events.js';
import type { InitiativeResult } from './initiative.js';
import type { CombatClock, WorldClock } from './time.js';

/** A stable identifier chosen by the caller. Never a human player, a slot or a device. */
export type TurnParticipantId = string;

/** A place in the turn order. Whoever is not eligible keeps the place and is skipped. */
export interface TurnSlot {
  readonly participantId: TurnParticipantId;
  readonly eligible: boolean;
}

export type TurnContext = 'exploration' | 'combat';

/** A turn that has started: the only phase with budgets. */
export interface ActiveTurn {
  readonly status: 'turn-active';
  readonly participantId: TurnParticipantId;
  readonly budgets: TurnBudgets;
  /** How the initial budgets were obtained. Later changes do not alter it. */
  readonly allocations: {
    readonly movement: PointAllocation;
    readonly action: PointAllocation;
  };
}

export type TurnPhase =
  /** Before the first round and after every completed one. */
  | { readonly status: 'between-rounds' }
  /** It is the participant's turn, but it has not started: there are no budgets yet. */
  | { readonly status: 'awaiting-turn'; readonly participantId: TurnParticipantId }
  | ActiveTurn;

export const TURN_DATA_VERSION = 1;

interface TurnSequence {
  readonly version: typeof TURN_DATA_VERSION;
  /** In turn order. */
  readonly participants: readonly TurnSlot[];
  /** The current round, or the last one when between rounds. 0 before the first. */
  readonly round: number;
  readonly phase: TurnPhase;
}

/** Turns of the party on the overworld. Plain JSON-compatible data. */
export interface ExplorationTurns extends TurnSequence {
  readonly context: 'exploration';
  readonly clock: WorldClock;
}

/** Turns of one combat. Plain JSON-compatible data. */
export interface CombatTurns extends TurnSequence {
  readonly context: 'combat';
  readonly clock: CombatClock;
  /** Rolled once. Its entries are in turn order. */
  readonly initiative: InitiativeResult;
}

/** Exploration that is on hold. No turn operation accepts it until it is resumed. */
export interface SuspendedExploration {
  readonly context: 'suspended-exploration';
  /** Given by whoever suspended it. The engine attaches no meaning to it. */
  readonly reason: string;
  readonly exploration: ExplorationTurns;
}

export type RunningTurns = ExplorationTurns | CombatTurns;

export type TurnFailure =
  | {
      readonly ok: false;
      readonly reason:
        | 'no-round-in-progress'
        | 'round-in-progress'
        | 'turn-not-started'
        | 'turn-already-started'
        | 'not-current-participant'
        | 'participant-not-eligible'
        | 'no-eligible-participants'
        | 'unknown-participant';
    }
  | InsufficientPoints;

export interface InsufficientPoints {
  readonly ok: false;
  readonly reason: 'insufficient-points';
  /** How many points of each kind are lacking. */
  readonly missing: PointAmounts;
}

export interface TurnSuccess<State> {
  readonly ok: true;
  readonly state: State;
  /** What happened, in order. */
  readonly events: readonly TurnEvent[];
}

/** A new state and what happened, or why nothing changed. The given state never changes. */
export type TurnTransition<State> = TurnSuccess<State> | TurnFailure;
