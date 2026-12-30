import type { HexCoordinate } from '../board/index.js';
import type { CharacterId } from '../characters/index.js';
import type { EffectProvider, QuestMilestoneEvent } from '../integration/index.js';
import type { SerializedRandomState } from '../random/index.js';
import type {
  RewardDelivery,
  SessionEvent,
  SessionRefusal,
  SessionRules,
  SystemTransition,
} from '../session/index.js';
import type { CheckOutcome } from '../skill-checks/index.js';
import type { RoundDuration } from '../turns/index.js';
import type { EncounterCatalog } from './catalog.js';
import type { EncounterRequirement } from './definitions.js';

export const ENCOUNTER_STATUSES = [
  'undiscovered',
  'available',
  /** A choice was made, and there are more to make. */
  'in-progress',
  /** Only `combat-ended` continues it. */
  'awaiting-combat',
  'resolved',
  'failed',
  'expired',
] as const;
export type EncounterStatus = (typeof ENCOUNTER_STATUSES)[number];

/** Who does what. They can be the same character. */
export interface EncounterParticipation {
  /** Chooses, spends the points and pays. */
  readonly characterId: CharacterId;
  /** Makes the check. */
  readonly performerId: CharacterId;
  /** Receives rewards that are not for everyone. */
  readonly recipientId: CharacterId;
  /** Everyone involved, the others included. They take part in a combat. */
  readonly participantIds: readonly CharacterId[];
}

export interface EncounterChoiceRecord extends EncounterParticipation {
  readonly choiceId: string;
  /** Repetition of the encounter, from 0. */
  readonly repetition: number;
  readonly outcomeId: string;
}

export interface PendingEncounterCombat extends EncounterParticipation {
  /** Of the request, and of the event that will answer it. */
  readonly combatId: string;
  /** Of the combat in the definition. */
  readonly definitionId: string;
}

export interface EncounterEnding {
  readonly status: 'resolved' | 'failed' | 'expired';
  /** Null when it expired. */
  readonly outcomeId: string | null;
  /** Completed rounds of the world. */
  readonly endedAt: number;
}

/** One encounter in one place. Its text, choices and numbers stay in the catalog. */
export interface EncounterInstance {
  readonly encounterId: string;
  readonly definitionId: string;
  /** Null when it is not tied to a tile. */
  readonly coordinate: HexCoordinate | null;
  readonly status: EncounterStatus;
  readonly stageId: string;
  readonly deadline: RoundDuration<'world'> | null;
  /** Outcomes so far. Names combats, effects and changes, so that none repeats. */
  readonly step: number;
  /** One for each repetition that ended, the last one being the current one if it has ended. */
  readonly endings: readonly EncounterEnding[];
  readonly choices: readonly EncounterChoiceRecord[];
  readonly combat: PendingEncounterCombat | null;
  readonly deliveries: readonly RewardDelivery[];
}

export const QUEST_STATUSES = [
  'unavailable',
  'available',
  'active',
  'completed',
  'failed',
] as const;
export type QuestStatus = (typeof QUEST_STATUSES)[number];

export const QUEST_OBJECTIVE_STATUSES = ['locked', 'active', 'completed', 'failed'] as const;
export type QuestObjectiveStatus = (typeof QUEST_OBJECTIVE_STATUSES)[number];

export interface QuestInstance {
  readonly questId: string;
  readonly status: QuestStatus;
  readonly objectives: readonly {
    readonly objectiveId: string;
    readonly status: QuestObjectiveStatus;
  }[];
  readonly deadline: RoundDuration<'world'> | null;
  /** Who accepted it or completed an objective. */
  readonly characterIds: readonly CharacterId[];
  readonly reachedMilestoneIds: readonly string[];
  /** Empty until it is completed. Without a delivery, a reward is due. */
  readonly rewards: readonly {
    readonly rewardId: string;
    readonly delivery: RewardDelivery | null;
  }[];
}

/** Everything that this system remembers. Immutable, plain, JSON-compatible data. */
export interface EncounterState {
  readonly encounters: readonly EncounterInstance[];
  /** Every quest of the catalog, in its order. */
  readonly quests: readonly QuestInstance[];
  /** Encounters that each table has produced. */
  readonly draws: readonly { readonly tableId: string; readonly count: number }[];
  /** For tables only. Checks use the generator of the session. */
  readonly random: SerializedRandomState;
}

/** What other systems know now, supplied by the coordinator with every call. */
export interface EncounterWorld {
  /** Finished buildings that stand. */
  readonly buildings: readonly {
    readonly buildingId: string;
    readonly definitionId: string;
    readonly level: number;
  }[];
  /** Whatever else content asks for with a `fact` condition. */
  readonly facts: readonly string[];
  /**
   * Who agreed to take part when somebody else acts. How they are invited and agree is an open
   * decision, so without this only the acting character can take part.
   */
  readonly authorizedCharacterIds: readonly CharacterId[];
  /** Without it, everyone can act. */
  readonly effectsOn?: EffectProvider;
}

/** Content, configuration and projections. Never saved. */
export interface EncounterContext {
  readonly catalog: EncounterCatalog;
  readonly rules: SessionRules;
  readonly world: EncounterWorld;
  /** The design leaves them open, so there are no defaults. */
  readonly actionCosts: { readonly acceptQuest: number; readonly claimReward: number };
}

/** An intention of a player. Difficulty, costs and results come from content. */
export type EncounterCommand =
  | ({
      readonly type: 'choose-in-encounter';
      readonly encounterId: string;
      readonly choiceId: string;
    } & EncounterParticipation)
  | {
      readonly type: 'accept-quest';
      readonly questId: string;
      readonly characterId: CharacterId;
    }
  | {
      readonly type: 'claim-quest-reward';
      readonly questId: string;
      readonly rewardId: string;
      readonly characterId: CharacterId;
    };

/** Why a choice cannot be made now. */
export type EncounterObstacle =
  | {
      readonly kind:
        | 'not-open'
        | 'expired'
        | 'no-attempts-left'
        | 'too-far'
        | 'participant-count'
        | 'not-participating';
    }
  | {
      readonly kind: 'not-authorized' | 'cannot-act' | 'participant-too-far';
      readonly characterId: CharacterId;
    }
  | { readonly kind: 'requirement'; readonly requirement: EncounterRequirement }
  /** Control, turn, points or items. */
  | { readonly kind: 'session'; readonly refusal: SessionRefusal };

export type EncounterRefusal =
  | SessionRefusal
  | {
      readonly ok: false;
      readonly reason:
        | 'unknown-encounter'
        | 'unknown-choice'
        | 'unknown-quest'
        | 'quest-not-available'
        | 'reward-not-due'
        | 'encounter-already-known'
        | 'no-encounter-left';
    }
  | {
      readonly ok: false;
      readonly reason: 'choice-unavailable';
      readonly obstacles: readonly EncounterObstacle[];
    };

interface OfEncounter {
  readonly encounterId: string;
  readonly definitionId: string;
}
interface OfQuest {
  readonly questId: string;
}

/** Facts that only concern this system and whoever shows them. */
export type EncounterEvent =
  | (OfEncounter & { readonly type: 'encounter-discovered' | 'encounter-reopened' })
  | (OfEncounter &
      EncounterParticipation & {
        readonly type: 'encounter-choice-made';
        readonly choiceId: string;
        /** Null when there was no check. The roll is in `check-resolved`, just before. */
        readonly checkOutcome: CheckOutcome | null;
      })
  | (OfEncounter & {
      readonly type: 'encounter-outcome';
      readonly outcomeId: string;
      readonly narrative: string;
    })
  | (OfEncounter & { readonly type: 'encounter-combat-requested'; readonly combatId: string })
  | (OfEncounter & {
      readonly type: 'encounter-ended';
      readonly status: EncounterEnding['status'];
      readonly outcomeId: string | null;
    })
  | { readonly type: 'encounter-table-drawn'; readonly tableId: string; readonly found: boolean }
  | (OfQuest & {
      readonly type: 'quest-available' | 'quest-activated' | 'quest-completed';
    })
  | (OfQuest & {
      readonly type: 'quest-failed';
      readonly reason: 'deadline' | 'consequence' | 'no-route-left';
    })
  | (OfQuest & {
      readonly type: 'quest-objective-changed';
      readonly objectiveId: string;
      readonly status: QuestObjectiveStatus;
    })
  | (OfQuest & { readonly type: 'quest-reward-due'; readonly rewardId: string });

export type EncounterSystemEvent = SessionEvent | EncounterEvent | QuestMilestoneEvent;

export type EncounterTransition = SystemTransition<
  EncounterState,
  EncounterSystemEvent,
  EncounterRefusal
>;
