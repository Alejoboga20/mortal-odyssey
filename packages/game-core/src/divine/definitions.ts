import type { HexCoordinate } from '../board/index.js';
import type {
  AttributeId,
  CharacterModifier,
  ContentMetadata,
  SkillId,
} from '../characters/index.js';
import type { Cause, CombatEndedEvent, TraversalEffect } from '../integration/index.js';
import type { ItemCost } from '../session/index.js';
import type { CheckOutcome, OutcomePolicy } from '../skill-checks/index.js';

/*
 * The shape of the data that `game-content` supplies. Plain, JSON-compatible data. A god is only data:
 * no rule knows any of them by name.
 */

export type DeityId = string;

/** Costs that gods can change. Whoever owns the cost multiplies and rounds it. */
export const DIVINE_COST_CATEGORIES = ['crafting', 'construction'] as const;
export type DivineCostCategory = (typeof DIVINE_COST_CATEGORIES)[number];

export interface DivineCostChange {
  readonly category: DivineCostCategory;
  /** Of the usual cost: 125 is a quarter more, 90 a tenth less. */
  readonly percent: number;
}

/** What a state gives for as long as it lasts. Never something with a duration. */
export interface DivineBenefit {
  readonly modifiers?: readonly Pick<CharacterModifier, 'target' | 'value'>[];
  readonly costChanges?: readonly DivineCostChange[];
}

export interface FavorThreshold extends DivineBenefit {
  /** The least favor that has the benefit. Benefits of lower thresholds stay. */
  readonly favor: number;
}

/** The kinds of places where a god can be worshipped. */
export const DIVINE_PLACE_KINDS = ['temple', 'sanctuary'] as const;
export type DivinePlaceKind = (typeof DIVINE_PLACE_KINDS)[number];

/** How often one character may do something. */
export interface DivineLimit {
  readonly uses: number;
  /** Rounds of the world clock in which the uses count, or null for the whole campaign. */
  readonly everyRounds: number | null;
}

interface DivineDefinition {
  /** Unique among definitions of its kind, over all gods. Saved states refer to it. */
  readonly id: string;
  readonly name: string;
}

/** What a character has to do and pay for a god. */
export interface DivineAct extends DivineDefinition {
  /** Any of them is enough. An empty list means anywhere. */
  readonly places: readonly DivinePlaceKind[];
  readonly actionCost: number;
  /** From what the character carries. */
  readonly cost: ItemCost;
  /** Only for characters who unlocked it: see `DivineReward`. */
  readonly opportunityId?: string;
}

export interface DivineCheck {
  readonly skillId: SkillId;
  readonly attributeId?: AttributeId;
  readonly difficulty: number;
  readonly policy: OutcomePolicy;
}

/** Something certain, or something that depends on a check. Outcomes left out give nothing. */
export type DivineOutcome<Result> =
  | { readonly check: null; readonly result: Result }
  | {
      readonly check: DivineCheck;
      readonly results: Readonly<Partial<Record<CheckOutcome, Result>>>;
    };

/** Materials or money for favor. Only for the patron of the character. */
export interface OfferingDefinition extends DivineAct {
  /** How much favor it gives. */
  readonly favor: DivineOutcome<number>;
  readonly limit: DivineLimit;
}

/** Which tiles something happens on. */
export type DivineArea =
  | { readonly kind: 'tiles'; readonly coordinates: readonly HexCoordinate[] }
  /**
   * Around the settlement for a wrath, and around the character who asks for an intervention. Only
   * tiles that the effect would change, and none with a character on it when it blocks.
   */
  | {
      readonly kind: 'around';
      readonly minimumDistance: number;
      readonly maximumDistance: number;
      /** How many of them, chosen at random. Null for all. */
      readonly count: number | null;
    };

/** What a god does. Each becomes a request to the system that owns it. */
export type DivineConsequence =
  | {
      readonly kind: 'effect';
      /** Of the content of the effects system. */
      readonly definitionId: string;
      /** Of the world clock. Never endless: what lasts forever is a `DivineBenefit`. */
      readonly rounds: number;
    }
  | { readonly kind: 'remove-effects'; readonly definitionId: string }
  /** Heals, or damages with a negative amount. */
  | { readonly kind: 'health'; readonly amount: number }
  | {
      readonly kind: 'traversal';
      readonly effect: TraversalEffect;
      readonly area: DivineArea;
      readonly rounds: number;
    };

export type InterventionTarget =
  | { readonly kind: 'self' }
  | { readonly kind: 'party' }
  /** One character, also the one who asks. */
  | { readonly kind: 'character'; readonly maximumDistance: number | null };

/** Help that a character asks of their patron, paid with favor. */
export interface InterventionDefinition extends DivineAct {
  readonly favorCost: number;
  /** Null when only the favor limits it. */
  readonly limit: DivineLimit | null;
  readonly target: InterventionTarget;
  readonly consequences: readonly DivineConsequence[];
}

/** The lasting parts of a wrath, which can end one by one. */
export const WRATH_PARTS = ['effects', 'traversal', 'costs'] as const;
export type WrathPart = (typeof WRATH_PARTS)[number];

/** What follows when the temple of a god is demolished. It always ends by itself. */
export interface WrathDefinition {
  readonly name: string;
  /** Rounds of the world clock. No consequence lasts longer. */
  readonly rounds: number;
  /** When the same god is still angry. The wraths of different gods always coexist. */
  readonly whenRepeated: 'coexist' | 'replace';
  /** At once, for all four characters. */
  readonly consequences: readonly DivineConsequence[];
  /** Effects on enemies of combats that begin during the wrath: see `enemyWrathRequests`. */
  readonly enemyEffectIds?: readonly string[];
  readonly costChanges?: readonly DivineCostChange[];
}

/** A way to calm a god. Not free, so that changing temples keeps its price. */
export type AppeasementDefinition =
  | (DivineAct & {
      readonly kind: 'offering';
      /** Which parts of the wrath end. */
      readonly ends: DivineOutcome<readonly WrathPart[]>;
    })
  | (DivineDefinition & {
      readonly kind: 'milestone';
      readonly questId: string;
      readonly milestoneId: string;
      readonly ends: readonly WrathPart[];
    });

export interface DeityDefinition {
  readonly id: DeityId;
  readonly name: string;
  readonly domain: string;
  /** Needed to choose this god during the campaign, but not at its beginning. */
  readonly patronOpportunityId?: string;
  /** From low to high. */
  readonly favorThresholds: readonly FavorThreshold[];
  readonly offerings: readonly OfferingDefinition[];
  readonly interventions: readonly InterventionDefinition[];
  readonly temple: {
    /** Buildings of the construction content that are temples of this god. */
    readonly buildingDefinitionIds: readonly string[];
    readonly blessing: DivineBenefit;
  };
  /** Null when no consequences are defined yet. */
  readonly wrath: WrathDefinition | null;
  readonly appeasements: readonly AppeasementDefinition[];
  /** For whoever draws it. No rule reads it. */
  readonly presentation?: { readonly templeAssetId?: string };
  readonly metadata?: ContentMetadata;
}

/** An event of another system that pleases or offends a god. */
export type DivineRewardTrigger =
  | {
      readonly type: 'quest-milestone-reached';
      readonly questId: string;
      readonly milestoneId: string;
    }
  | {
      readonly type: 'combat-ended';
      readonly outcome: CombatEndedEvent['outcome'];
      /** Only combats with this cause. */
      readonly cause?: Cause;
    };

/** What the characters of an event receive. */
export interface DivineReward {
  readonly id: string;
  readonly trigger: DivineRewardTrigger;
  readonly deityId: DeityId;
  /** For those whose patron the god is. Can be negative. */
  readonly favor?: number;
  /** For all of them. */
  readonly opportunityIds?: readonly string[];
}

/** The Game Design Document leaves these open, so there are no defaults. */
export interface DivineRules {
  readonly favor: { readonly minimum: number; readonly maximum: number };
  readonly patronage: {
    readonly initialFavor: number;
    /** With the new patron. All favor of the previous one is lost: section 13 of the GDD. */
    readonly favorAfterChange: number;
    readonly actionCost: number;
    /** Where a patron can be chosen during the campaign. An empty list means anywhere. */
    readonly places: readonly DivinePlaceKind[];
  };
}

export interface DivineDefinitions {
  readonly rules: DivineRules;
  /** Only those of the campaign. */
  readonly deities: readonly DeityDefinition[];
  readonly rewards: readonly DivineReward[];
}
