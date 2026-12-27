import type { PointAllocation } from './allocation.js';
import type { TurnBudgets } from './budgets.js';
import type { InitiativeResult } from './initiative.js';
import type { ClockKind } from './time.js';
import type { TurnContext, TurnParticipantId } from './types.js';

interface InRound {
  readonly context: TurnContext;
  readonly round: number;
}

interface OfParticipant extends InRound {
  readonly participantId: TurnParticipantId;
}

/** Facts about a transition. Plain JSON-compatible data, without identifiers or timestamps. */
export type TurnEvent =
  | (InRound & { readonly type: 'round-started' })
  | (InRound & { readonly type: 'round-completed' })
  | (OfParticipant & {
      readonly type: 'turn-started';
      readonly movement: PointAllocation;
      readonly action: PointAllocation;
    })
  | (OfParticipant & {
      readonly type: 'turn-ended';
      /** The budgets at the end. Whatever remains is lost. */
      readonly budgets: TurnBudgets;
    })
  | (OfParticipant & {
      readonly type: 'movement-points-spent' | 'action-points-spent';
      readonly amount: number;
      readonly remaining: number;
    })
  | (OfParticipant & {
      readonly type: 'budgets-changed';
      readonly reason: string;
      readonly before: TurnBudgets;
      readonly after: TurnBudgets;
    })
  | (OfParticipant & { readonly type: 'eligibility-changed'; readonly eligible: boolean })
  | {
      readonly type: 'turn-order-changed';
      readonly context: 'exploration';
      readonly order: readonly TurnParticipantId[];
    }
  | {
      readonly type: 'initiative-resolved';
      readonly context: 'combat';
      readonly initiative: InitiativeResult;
    }
  | {
      readonly type: 'clock-advanced';
      readonly clock: ClockKind;
      readonly from: number;
      readonly to: number;
      /** `round-completed`, or the reason given to `advanceWorldClock`. */
      readonly reason: string;
    }
  | {
      readonly type: 'context-suspended' | 'context-resumed';
      readonly context: 'exploration';
      readonly reason: string;
    };
