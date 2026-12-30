/*
 * What authors write: plain, JSON-compatible data that `createEncounterCatalog` checks. Every field is
 * required, so that nothing about a story or its balance is decided by a silent default.
 *
 * Content refers to encounters by their definition, never by where they were placed.
 */
import type { ExplorationStatus, HexCoordinate, TerrainId } from '../board/index.js';
import type { AttributeId, ProfessionId, SkillId } from '../characters/index.js';
import type { CombatEndedEvent, TraversalEffect } from '../integration/index.js';
import type { CheckModifier, CheckOutcome, OutcomePolicy } from '../skill-checks/index.js';

/** An amount of one item. Items that do not stack become as many individual instances. */
export interface EncounterItemAmount {
  readonly itemId: string;
  readonly quantity: number;
}

/** Something that is true or not. Nothing here changes a state or rolls. */
export type EncounterCondition =
  /** This many endings of encounters of this kind, with one of the outcomes, or resolved if null. */
  | {
      readonly kind: 'encounter';
      readonly definitionId: string;
      readonly outcomeIds: readonly string[] | null;
      readonly count: number;
    }
  | {
      readonly kind: 'quest';
      readonly questId: string;
      readonly status: 'active' | 'completed' | 'failed';
    }
  | {
      readonly kind: 'objective';
      readonly questId: string;
      readonly objectiveId: string;
      readonly status: 'completed' | 'failed';
    }
  /** A finished building of this kind stands. */
  | { readonly kind: 'building'; readonly definitionId: string; readonly minimumLevel: number }
  /** Carried or stored, not equipped. `character` is whoever acts, so only choices can use it. */
  | {
      readonly kind: 'items';
      readonly holder: 'character' | 'party' | 'storage';
      readonly items: readonly EncounterItemAmount[];
    }
  | {
      readonly kind: 'characters-near';
      readonly coordinate: HexCoordinate;
      readonly radius: number;
      readonly minimum: number;
    }
  | { readonly kind: 'tile-known'; readonly coordinate: HexCoordinate }
  /** Of whoever makes the check. Only in choices. There is deliberately no profession condition. */
  | { readonly kind: 'skill'; readonly skillId: SkillId; readonly minimum: number }
  /** Something that only the coordinator knows: see `EncounterWorld.facts`. */
  | { readonly kind: 'fact'; readonly factId: string };

/** Conditions, or alternatives of which one is enough. */
export type EncounterRequirement =
  EncounterCondition | { readonly kind: 'any'; readonly of: readonly EncounterCondition[] };

/** Handed over at once by `deliverReward`. What does not fit waits on the tile of the recipient. */
export interface EncounterRewardDefinition {
  readonly id: string;
  /** `chosen` is named by the command. With `each-participant` everyone gets all of it. */
  readonly recipient: 'chosen' | 'each-participant';
  readonly items: readonly EncounterItemAmount[];
  readonly drachmas: number;
}

export interface EncounterCost {
  /** `storage` only works at the settlement. Drachmas are always the character's. */
  readonly source: 'inventory' | 'storage';
  readonly items: readonly EncounterItemAmount[];
  readonly drachmas: number;
}

/** `actor` chose, and `performer` made the check. Outside of choices there is only `party`. */
export type EncounterTarget = 'actor' | 'performer' | 'participants' | 'party';

/** Tiles of the board, or as seen from the tile of the encounter. */
export interface EncounterArea {
  readonly origin: 'board' | 'encounter';
  readonly coordinates: readonly HexCoordinate[];
}

/** What happens because of an outcome, in the order written. */
export type EncounterConsequence =
  | { readonly kind: 'reveal-tiles'; readonly area: EncounterArea }
  /** Makes undiscovered encounters of this kind available, whatever their conditions. */
  | { readonly kind: 'unlock-encounter'; readonly definitionId: string }
  /** Whatever its prerequisites. Does nothing if it was active before. */
  | { readonly kind: 'activate-quest' | 'fail-quest'; readonly questId: string }
  /** The first of the two decides. Also remembered before the quest is active. */
  | {
      readonly kind: 'complete-objective' | 'fail-objective';
      readonly questId: string;
      readonly objectiveId: string;
    }
  | {
      readonly kind: 'apply-effect';
      readonly definitionId: string;
      readonly to: EncounterTarget;
      readonly duration: { readonly clock: 'world'; readonly rounds: number } | null;
    }
  | {
      readonly kind: 'remove-effect';
      readonly definitionId: string;
      readonly to: EncounterTarget;
    }
  /** Every effect that this encounter or quest caused. */
  | { readonly kind: 'remove-own-effects' }
  | {
      readonly kind: 'change-health';
      readonly to: EncounterTarget;
      /** Damage is negative. Never 0. */
      readonly amount: number;
    }
  | {
      readonly kind: 'change-traversal';
      readonly area: EncounterArea;
      readonly effect: TraversalEffect;
      readonly rounds: number | null;
    }
  /** Every change that this encounter or quest caused. */
  | { readonly kind: 'end-own-traversal-changes' }
  /** Only for outcomes. At most once in each repetition of the encounter. */
  | { readonly kind: 'reward'; readonly reward: EncounterRewardDefinition }
  /**
   * Only for outcomes, paid by whoever chose. `required` is checked before the roll, so the choice
   * needs it whatever the roll, and combat cannot use it. `available` takes what there is.
   */
  | {
      readonly kind: 'pay';
      readonly policy: 'required' | 'available';
      readonly cost: EncounterCost;
    };

export interface EncounterOutcomeDefinition {
  /** Unique in the encounter. */
  readonly id: string;
  /** For the event. Never part of a preview. */
  readonly narrative: string;
  readonly consequences: readonly EncounterConsequence[];
  readonly then:
    | { readonly kind: 'resolved' | 'failed' }
    /** The encounter goes on. The same stage again is a retry, or a withdrawal. */
    | { readonly kind: 'stage'; readonly stageId: string }
    | { readonly kind: 'combat'; readonly combatId: string };
}

export interface EncounterCheckDefinition {
  readonly skillId: SkillId;
  /** Null for the usual attribute of the skill. */
  readonly attributeId: AttributeId | null;
  readonly difficulty: number;
  readonly policy: OutcomePolicy;
  /**
   * Modifiers of the situation. With professions they only count for those: an advantage, never a
   * permission.
   */
  readonly situation: readonly {
    readonly modifier: CheckModifier;
    readonly professionIds: readonly ProfessionId[] | null;
  }[];
}

export interface EncounterChoiceDefinition {
  /** Unique in the encounter. */
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly requirements: readonly EncounterRequirement[];
  readonly actionPoints: number;
  /** Paid before the outcome is known. */
  readonly cost: EncounterCost | null;
  /** What players are told about the dangers. The outcomes themselves are not shown. */
  readonly risks: readonly string[];
  /** In one repetition of the encounter. Null for any number. */
  readonly maximumAttempts: number | null;
  readonly resolution:
    | { readonly kind: 'automatic'; readonly outcome: EncounterOutcomeDefinition }
    | {
        readonly kind: 'check';
        readonly check: EncounterCheckDefinition;
        /** Exactly those that the policy supports. */
        readonly outcomes: Readonly<Partial<Record<CheckOutcome, EncounterOutcomeDefinition>>>;
      };
}

/** A situation with its choices. At least one of them has no limit of attempts. */
export interface EncounterStageDefinition {
  readonly id: string;
  readonly description: string;
  readonly choices: readonly EncounterChoiceDefinition[];
}

export interface EncounterCombatDefinition {
  readonly id: string;
  /** Of the combat content, like the definitions of the enemies. */
  readonly arenaId: string;
  readonly enemyDefinitionIds: readonly string[];
  readonly outcomes: Readonly<Record<CombatEndedEvent['outcome'], EncounterOutcomeDefinition>>;
}

export type EncounterDiscovery =
  /** The party knows, or sees, its tile. */
  | {
      readonly kind: 'tile';
      readonly status: Exclude<ExplorationStatus, 'unknown'>;
      readonly conditions: readonly EncounterRequirement[];
    }
  /** Any character is this close. */
  | {
      readonly kind: 'presence';
      readonly radius: number;
      readonly conditions: readonly EncounterRequirement[];
    }
  /** As soon as the conditions hold. */
  | { readonly kind: 'conditions'; readonly conditions: readonly EncounterRequirement[] }
  /** Only by `unlock-encounter`, or drawn from a table. */
  | { readonly kind: 'unlocked' }
  /** Only by `announceEncounter`. */
  | { readonly kind: 'world-event' };

export interface EncounterDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly location:
    /** Whoever acts must be this close. Null accepts any terrain. */
    | {
        readonly kind: 'tile';
        readonly radius: number;
        readonly terrainIds: readonly TerrainId[] | null;
      }
    | { readonly kind: 'anywhere' };
  readonly discovery: EncounterDiscovery;
  /** Of every choice. */
  readonly availability: readonly EncounterRequirement[];
  /** Everyone involved, whoever acts included. Four of four is the whole party. */
  readonly participants: {
    readonly minimum: number;
    readonly maximum: number;
    /** From whoever acts. Null does not look at it. The design leaves this open. */
    readonly maximumDistance: number | null;
  };
  /** The first one is where it begins. */
  readonly stages: readonly EncounterStageDefinition[];
  readonly combats: readonly EncounterCombatDefinition[];
  /** Always finite. A failure counts too. */
  readonly repeatability: {
    readonly maximum: number;
    /** Completed rounds of the world until it is available again. Not used when the maximum is 1. */
    readonly afterRounds: number;
  };
  /** Rounds of the world from the discovery. Null for none. */
  readonly deadline: {
    readonly rounds: number;
    readonly consequences: readonly EncounterConsequence[];
  } | null;
}

/** Random opportunities. When to draw is up to the caller: the design leaves the frequency open. */
export interface EncounterTableDefinition {
  readonly id: string;
  /** Encounters it can ever produce, in total. */
  readonly maximumEncounters: number;
  /** Against the weights of the entries. */
  readonly nothingWeight: number;
  readonly entries: readonly {
    readonly definitionId: string;
    readonly weight: number;
    readonly maximum: number;
    readonly conditions: readonly EncounterRequirement[];
  }[];
}

export interface QuestObjectiveDefinition {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** All of them first. After a failure, this one is the alternative. */
  readonly after: readonly {
    readonly objectiveId: string;
    readonly status: 'completed' | 'failed';
  }[];
  readonly goal:
    /** Only by `complete-objective`. */
    | { readonly kind: 'narrative' }
    | {
        readonly kind: 'requirements';
        readonly requirements: readonly EncounterRequirement[];
        /**
         * `once` stays completed. `while-met` opens again if they stop holding before the quest is
         * completed, such as when a building is demolished.
         */
        readonly keep: 'once' | 'while-met';
      };
}

export interface QuestDefinition {
  readonly id: string;
  /** Only milestones of the main line can raise the level. */
  readonly line: 'main' | 'side';
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly prerequisites: readonly EncounterRequirement[];
  /** When the prerequisites hold: at once, or when a player accepts. Or only by `activate-quest`. */
  readonly activation: 'automatic' | 'accept' | 'consequence';
  readonly objectives: readonly QuestObjectiveDefinition[];
  /** Alternative ways to complete it: all objectives of one of them. Others are optional. */
  readonly routes: readonly (readonly string[])[];
  /** Rounds of the world from the activation. Null for none. */
  readonly deadlineRounds: number | null;
  readonly milestones: readonly {
    /** Unique among all quests, because the level depends on it. */
    readonly id: string;
    /** Null when the quest is completed. */
    readonly objectiveId: string | null;
  }[];
  /** Due when it is completed. A character claims each. */
  readonly rewards: readonly Omit<EncounterRewardDefinition, 'recipient'>[];
  readonly onSuccess: readonly EncounterConsequence[];
  readonly onFailure: readonly EncounterConsequence[];
}

export interface EncounterContent {
  readonly encounters: readonly EncounterDefinition[];
  readonly quests: readonly QuestDefinition[];
  readonly tables: readonly EncounterTableDefinition[];
}
