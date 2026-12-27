import type { AttributeId, AttributeModifierRule, AttributeValues } from './attributes.js';

/*
 * The shape of the data that `game-content` supplies. Everything is plain, JSON-compatible data, and
 * characters refer to it by identifier.
 */

/** Open identifiers: the rules attach no meaning to any value. */
export type SkillId = string;
export type ProfessionId = string;
export type TechniqueId = string;

/**
 * Derived statistics. The last four are added to numbers that other systems own: movement points,
 * action points, initiative rolls and inventory slots.
 */
export const STATISTIC_IDS = [
  'maximumHealth',
  'defense',
  'armor',
  'movementModifier',
  'actionModifier',
  'initiativeModifier',
  'inventorySlotModifier',
] as const;
export type StatisticId = (typeof STATISTIC_IDS)[number];

export interface ContentMetadata {
  /** Whether product has approved the numbers. */
  readonly balance: 'provisional' | 'approved';
  /** Where the definition comes from, or what is missing. */
  readonly notes?: string;
}

export interface SkillDefinition {
  readonly id: SkillId;
  readonly name: string;
  /** The usual attribute. A check may use another one. */
  readonly attributeId: AttributeId;
}

/** A reference for a future ability system. Says who may have a technique, not what it does. */
export interface TechniqueDefinition {
  readonly id: TechniqueId;
  readonly name: string;
  /** An integer from 1. */
  readonly minimumLevel: number;
}

export interface ProfessionDefinition {
  readonly id: ProfessionId;
  readonly name: string;
  readonly description: string;
  readonly baseAttributes: AttributeValues;
  /** Descriptive. The advantage itself is in the attributes, skills and bonuses. */
  readonly affinities: {
    readonly attributeIds: readonly AttributeId[];
    readonly skillIds: readonly SkillId[];
  };
  /** Skills that are left out start at 0. They can still be used and improved. */
  readonly startingSkills: Readonly<Record<SkillId, number>>;
  /** Techniques that only professions listing them have. */
  readonly techniqueIds: readonly TechniqueId[];
  readonly statisticBonuses?: Readonly<Partial<Record<StatisticId, number>>>;
  readonly metadata?: ContentMetadata;
}

/** `base` plus, for each attribute, its modifier times a factor. */
export interface StatisticFormula {
  readonly base: number;
  readonly attributeFactors?: Readonly<Partial<Record<AttributeId, number>>>;
  /** The lowest final value, after all bonuses and external modifiers. */
  readonly minimum?: number;
}

export interface LevelDefinition {
  /** Points to allocate that this level adds. Those of level 1 are the budget at creation. */
  readonly attributePoints: number;
  readonly skillPoints: number;
  /** The highest values that allocation may reach at this level, without external modifiers. */
  readonly attributeMaximum: number;
  readonly skillMaximum: number;
  /** Permanent bonuses that this level adds. */
  readonly statisticBonuses?: Readonly<Partial<Record<StatisticId, number>>>;
}

export interface CharacterRules {
  readonly attributeMinimum: number;
  readonly attributeModifier: AttributeModifierRule;
  readonly statistics: Readonly<Record<StatisticId, StatisticFormula>>;
  /** The first entry is level 1. Their number is the highest level. */
  readonly levels: readonly LevelDefinition[];
}

export interface CharacterDefinitions {
  readonly rules: CharacterRules;
  readonly skills: readonly SkillDefinition[];
  readonly techniques: readonly TechniqueDefinition[];
  readonly professions: readonly ProfessionDefinition[];
}
