import type { CharacterId } from '../characters/index.js';
import type {
  BuildingCompletedEvent,
  BuildingDemolishedEvent,
  BuildingPlace,
} from '../integration/index.js';
import type { SerializedRandomState } from '../random/index.js';
import type {
  SessionEvent,
  SessionRefusal,
  SessionRules,
  SystemTransition,
} from '../session/index.js';
import type { CheckOutcome } from '../skill-checks/index.js';
import type { ConstructionCatalog } from './catalog.js';
import type { ConstructionMaterial, ConstructionOutcome } from './definitions.js';

/** A building that stands. What it provides follows from its definition and level. */
export interface Building {
  /** Never used again, not even after a demolition. */
  readonly buildingId: string;
  readonly definitionId: string;
  readonly place: BuildingPlace;
  readonly level: number;
}

export type ConstructionTask =
  | { readonly kind: 'crafting'; readonly recipeId: string; readonly crafterId: CharacterId }
  | {
      readonly kind: 'building';
      readonly buildingId: string;
      readonly definitionId: string;
      readonly place: BuildingPlace;
      /** To be reached. Above 1 it is an upgrade of a building that stands. */
      readonly level: number;
    };

/** Work that was paid for and is not over. */
export interface ConstructionProject {
  readonly projectId: string;
  readonly task: ConstructionTask;
  /** All materials paid so far, for what an outcome or a cancellation returns. */
  readonly paid: readonly ConstructionMaterial[];
  /** Sessions done. The check comes with the last one. */
  readonly sessions: number;
  /** Checks made. */
  readonly attempts: number;
  /** The last round of the world clock with work, and its sessions. */
  readonly lastWork: { readonly round: number; readonly sessions: number };
}

/** Something that failed in a way that rules out trying again. */
export type ConstructionBlock =
  | { readonly kind: 'crafting'; readonly recipeId: string }
  | {
      readonly kind: 'building';
      readonly definitionId: string;
      readonly place: BuildingPlace;
      readonly level: number;
    };

/** Everything this system owns. Immutable, JSON-compatible data. */
export interface ConstructionState {
  readonly buildings: readonly Building[];
  readonly projects: readonly ConstructionProject[];
  readonly blocked: readonly ConstructionBlock[];
  /** Projects ever started. Their identifiers, and those of what they make, come from it. */
  readonly projectCount: number;
  /** For chance that is not a check of a character. Nothing uses it yet. */
  readonly random: SerializedRandomState;
}

/** Content and configuration. The design leaves the numbers open, so none has a default. */
export interface ConstructionRules {
  readonly session: SessionRules;
  readonly catalog: ConstructionCatalog;
  /** Tiles between a character and a field structure they work on or use. 0 is the same tile. */
  readonly fieldReach: number;
  /** What happens to fractions after multipliers. */
  readonly costRounding: 'up' | 'down';
  /** Of the materials that were paid, rounded down. */
  readonly cancelReturnPercent: number;
}

/** Changes a cost, such as a blessing. Several are multiplied with each other. */
export interface ConstructionCostMultiplier {
  /** Unique within a command. */
  readonly id: string;
  readonly target: 'materials' | 'drachmas';
  /** 100 changes nothing. */
  readonly percent: number;
}

/** What others decide or know about one command. Supplied by the coordinator, never by a player. */
export interface ConstructionContext {
  /** Available to this character, besides those of the buildings of this system. */
  readonly facilities: readonly string[];
  readonly costMultipliers: readonly ConstructionCostMultiplier[];
  /** Whether this character may spend shared resources now. Who decides that is open. */
  readonly storageSpendingApproved: boolean;
  /** The building whose demolition was approved collectively. How is open. */
  readonly approvedDemolitionId: string | null;
}

interface ByCharacter {
  readonly characterId: CharacterId;
}

interface WithPayment extends ByCharacter {
  /** Where materials come from. Drachmas are always the character's. */
  readonly source: 'inventory' | 'storage';
}

/** What players can do. Plain data: an intention, never a result. */
export type ConstructionCommand =
  | (WithPayment & { readonly type: 'start-crafting'; readonly recipeId: string })
  | (WithPayment & {
      readonly type: 'start-building';
      readonly definitionId: string;
      readonly place: BuildingPlace;
    })
  | (WithPayment & { readonly type: 'start-upgrade'; readonly buildingId: string })
  | (WithPayment & { readonly type: 'work-on-project'; readonly projectId: string })
  | (ByCharacter & { readonly type: 'cancel-project'; readonly projectId: string })
  | (ByCharacter & { readonly type: 'demolish-building'; readonly buildingId: string });

interface OfProject {
  readonly projectId: string;
  readonly task: ConstructionTask;
  readonly characterId: CharacterId;
}

/** Facts, in order. Only the two of `integration` concern other systems. */
export type ConstructionEvent =
  | SessionEvent
  | BuildingCompletedEvent
  | BuildingDemolishedEvent
  | (OfProject & { readonly type: 'construction-started' | 'construction-canceled' })
  | (OfProject & {
      readonly type: 'construction-advanced';
      readonly sessions: number;
      readonly sessionsNeeded: number;
    })
  /** A check was made. For a failure, this is what quests and campaigns need to offer a way out. */
  | (OfProject & {
      readonly type: 'construction-resolved';
      readonly outcome: CheckOutcome;
      readonly result: ConstructionOutcome['result'];
      readonly essential: boolean;
      readonly recoveryIds: readonly string[];
    });

export type ConstructionRefusalReason =
  | 'unknown-recipe'
  | 'unknown-building'
  | 'unknown-site'
  | 'unknown-project'
  | 'wrong-placement'
  | 'unsuitable-place'
  | 'place-occupied'
  | 'temple-exists'
  | 'not-at-settlement'
  | 'out-of-reach'
  | 'not-the-crafter'
  | 'no-further-level'
  | 'project-in-progress'
  | 'reattempt-blocked'
  | 'round-limit-reached'
  | 'storage-not-available'
  | 'storage-not-approved'
  | 'not-demolishable'
  | 'demolition-not-approved';

export type ConstructionRefusal =
  | SessionRefusal
  | { readonly ok: false; readonly reason: ConstructionRefusalReason }
  | {
      readonly ok: false;
      readonly reason: 'missing-facilities';
      readonly facilities: readonly string[];
    };

export type ConstructionTransition = SystemTransition<
  ConstructionState,
  ConstructionEvent,
  ConstructionRefusal
>;
