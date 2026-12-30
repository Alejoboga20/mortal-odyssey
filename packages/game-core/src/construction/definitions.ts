import type { AttributeId, ContentMetadata, ProfessionId, SkillId } from '../characters/index.js';
import type { TraversalEffect } from '../integration/index.js';
import type { EquipmentModifier } from '../inventory/index.js';
import type { CheckOutcome, OutcomePolicy } from '../skill-checks/index.js';

/*
 * The shape of the data that content supplies. Plain, JSON-compatible data. The Game Design Document
 * leaves all numbers open, so nothing here has a default.
 */

export interface ConstructionMaterial {
  /** A stackable item without properties. */
  readonly itemId: string;
  readonly quantity: number;
}

export interface ConstructionCost {
  readonly materials: readonly ConstructionMaterial[];
  /** Always paid by the character, never by the settlement. */
  readonly drachmas?: number;
}

/** How much work something takes. Only characters work, in their own turns. */
export interface ConstructionWork {
  /** Sessions until the check. The first one is part of the command that starts the project. */
  readonly sessions: number;
  /** Of each session. */
  readonly actionPoints: number;
  /** The most sessions of one project in a round of the world clock. Null for no limit. */
  readonly sessionsPerRound: number | null;
}

/** Makes a profession more efficient. Never a requirement, and never a bonus to the check. */
export interface ConstructionAffinity {
  readonly professionId: ProfessionId;
  /** Of the materials: 60 means 60 of 100. */
  readonly materialPercent: number;
}

/** What follows from one outcome of the check. */
export interface ConstructionOutcome {
  readonly result:
    | { readonly kind: 'complete' }
    /** Not yet: this many more sessions, and then another check. Nothing is paid again. */
    | { readonly kind: 'continue'; readonly sessions: number }
    /** The attempt is over. `reattempt` tells whether the same thing can be started again. */
    | { readonly kind: 'end'; readonly reattempt: boolean };
  /** Paid because of this outcome. Whoever cannot pay it cannot make the check. */
  readonly additionalCost?: ConstructionCost;
  /** Of the materials that were paid, rounded down. Not for `continue`. */
  readonly returnedPercent?: number;
  /** Effects on the character who made the check, such as an injury. Of the effects system. */
  readonly effects?: readonly {
    readonly definitionId: string;
    /** Of the world clock. Null until it is removed. */
    readonly rounds: number | null;
  }[];
  /** Ways out that campaigns or encounters offer now. This system only reports them. */
  readonly recoveryIds?: readonly string[];
}

export interface CraftingOutput {
  readonly itemId: string;
  readonly quantity: number;
  /** Kept as the property `quality` of the items. Leave it out for ordinary items. */
  readonly qualityId?: string;
  /** Added to those of the item. Only for equipment. */
  readonly modifiers?: readonly EquipmentModifier[];
}

export interface CraftingOutcome extends ConstructionOutcome {
  /** Exactly when the result is `complete`. */
  readonly outputs?: readonly CraftingOutput[];
}

/** What recipes and levels of buildings have in common. */
export interface ConstructionPlan<Outcome extends ConstructionOutcome = ConstructionOutcome> {
  readonly cost: ConstructionCost;
  readonly work: ConstructionWork;
  readonly skillId: SkillId;
  /** Instead of the usual attribute of the skill. */
  readonly attributeId?: AttributeId;
  readonly difficulty: number;
  readonly policy: OutcomePolicy;
  /** One for each outcome that the policy supports, and no others. */
  readonly outcomes: Readonly<Partial<Record<CheckOutcome, Outcome>>>;
  /** Capabilities of buildings, or whatever else the coordinator supplies. All are needed. */
  readonly facilities: readonly string[];
  readonly affinities?: readonly ConstructionAffinity[];
  /** Needed to finish a campaign. Then an attempt that ends without success must name a way out. */
  readonly essential: boolean;
}

export interface CraftingRecipe extends ConstructionPlan<CraftingOutcome> {
  readonly id: string;
  readonly name: string;
  readonly location: 'anywhere' | 'settlement';
  readonly metadata?: ContentMetadata;
}

/** `temple` has a rule: the settlement has one at most. The others only describe. */
export const CONSTRUCTION_CATEGORIES = [
  'temple',
  'service',
  'defense',
  'travel',
  'recovery',
] as const;
export type ConstructionCategory = (typeof CONSTRUCTION_CATEGORIES)[number];

/** What it takes to reach a level, and what the building does then. */
export interface BuildingLevel extends ConstructionPlan {
  readonly name?: string;
  /** Everything it provides at this level, not only what is new. */
  readonly capabilities: readonly string[];
  /** Of its tile, while it stands. Only for structures in the field. */
  readonly traversal?: TraversalEffect;
  /** Of the asset manifest. No rule reads it. */
  readonly assetId?: string;
}

export interface BuildingDefinition {
  readonly id: string;
  readonly name: string;
  readonly category: ConstructionCategory;
  readonly placement: 'settlement' | 'field';
  /** Terrains of the field that accept it. Leave it out for all. */
  readonly terrainIds?: readonly string[];
  /** The first one is level 1. */
  readonly levels: readonly BuildingLevel[];
  /** Null when it cannot be demolished. */
  readonly demolition: { readonly actionPoints: number } | null;
  readonly metadata?: ContentMetadata;
}

/** A predefined place of the settlement. Supplied by the scenario. */
export interface ConstructionSite {
  readonly id: string;
  /** Leave it out for all. */
  readonly categories?: readonly ConstructionCategory[];
}

export interface CraftingQuality {
  readonly id: string;
  readonly name: string;
}

export interface ConstructionDefinitions {
  readonly recipes: readonly CraftingRecipe[];
  readonly qualities: readonly CraftingQuality[];
  readonly buildings: readonly BuildingDefinition[];
  readonly sites: readonly ConstructionSite[];
}
