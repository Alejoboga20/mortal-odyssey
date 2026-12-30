import type { HexCoordinate, HexTile, TerrainId } from '../board/index.js';
import type { AttributeId, AttributeValues, SkillId, TechniqueId } from '../characters/index.js';
import type { DiceSpec } from '../dice/index.js';
import type { ApplyEffectRequest } from '../integration/index.js';
import type { CheckOutcome, OutcomePolicy } from '../skill-checks/index.js';
import type { CombatTurnConfig, InitiativePolicy, PointAmounts } from '../turns/index.js';

/*
 * The shape of the data that `game-content` supplies, and of the rules that the design has not fixed.
 * Everything is plain, JSON-compatible data. The engine has no defaults for rules: the caller supplies
 * them all.
 */

/** Section 12 of the Game Design Document. */
export const COMBAT_DAMAGE_TYPES = ['physical', 'fire', 'poison', 'psychic', 'divine'] as const;
export type CombatDamageType = (typeof COMBAT_DAMAGE_TYPES)[number];

/**
 * Damage taken of each type, in percent. 100 when left out, 50 for a resistance, 0 for an immunity,
 * 150 for a weakness.
 */
export type CombatDamageTaken = Readonly<Partial<Record<CombatDamageType, number>>>;

export type CombatAttackKind = 'melee' | 'ranged';

/** An effect that combat asks the effects system for. Combat knows nothing about it but its name. */
export interface CombatEffectApplication {
  /** Of the content of the effects system. */
  readonly definitionId: string;
  readonly duration: ApplyEffectRequest['duration'];
}

/** Which hexagons are affected, from the one that was chosen. */
export type CombatArea =
  | { readonly shape: 'single' }
  | { readonly shape: 'radius'; readonly radius: number }
  /** Every hexagon between the origin and the chosen one, which is included. The origin is not. */
  | { readonly shape: 'line' };

export interface CombatTargeting {
  /**
   * - `self`: always the hexagon of whoever uses it.
   * - `participant`: a hexagon with someone who can be affected.
   * - `tile`: any hexagon, for areas and terrain.
   */
  readonly mode: 'self' | 'participant' | 'tile';
  /** Distance to the chosen hexagon. Not used by `self`. */
  readonly range: { readonly minimum: number; readonly maximum: number };
  /** Whether the way to the chosen hexagon must be clear, as `CombatRules.sight` says. */
  readonly needsSight: boolean;
  readonly area: CombatArea;
  /** Who is affected in the area. `allies` in something harmful is what allows friendly fire. */
  readonly affects: {
    readonly self: boolean;
    readonly allies: boolean;
    readonly enemies: boolean;
  };
  /** Only participants in this condition are affected. `able` when left out. */
  readonly condition?: 'able' | 'downed';
}

/** What decides whether an ability works. */
export type CombatResolution =
  | { readonly kind: 'automatic' }
  /** A roll against the defense of each target. */
  | {
      readonly kind: 'attack';
      readonly attack: CombatAttackKind;
      readonly attributeId: AttributeId;
      /** Null when no skill helps. */
      readonly skillId: SkillId | null;
      /** Accuracy of the weapon or technique itself. */
      readonly modifier: number;
    }
  /** One skill check of the character, for all targets. Enemies have no such abilities. */
  | {
      readonly kind: 'check';
      readonly skillId: SkillId;
      readonly attributeId?: AttributeId;
      readonly difficulty: number;
      readonly policy: OutcomePolicy;
      /** The outcomes with which the ability works. */
      readonly worksOn: readonly CheckOutcome[];
    };

export interface CombatAmount {
  readonly dice: DiceSpec;
  /** Its modifier is added. Null when no attribute helps. */
  readonly attributeId: AttributeId | null;
}

/**
 * Something that can be done for points: an attack, a technique, a shield, a brazier. Who has it is
 * said elsewhere: by equipment, techniques, enemies, features and the universal list.
 */
export interface CombatAbilityDefinition {
  readonly id: string;
  readonly name: string;
  readonly cost: Partial<PointAmounts>;
  /** Taken from the inventory of the character. */
  readonly consumes?: readonly { readonly itemId: string; readonly quantity: number }[];
  /**
   * Rounds of the combat clock that must be completed before it can be used again. The round in which
   * it is used is the first.
   */
  readonly cooldownRounds?: number;
  readonly usesPerCombat?: number;
  readonly targeting: CombatTargeting;
  readonly resolution: CombatResolution;
  readonly damage?: CombatAmount & { readonly type: CombatDamageType };
  /** Only for those who are able. Whoever is downed needs the recovery of the effects system. */
  readonly healing?: CombatAmount;
  readonly effectsOnTarget?: readonly CombatEffectApplication[];
  /** Once, if the ability works on anyone. */
  readonly effectsOnActor?: readonly CombatEffectApplication[];
  /** Definitions of effects that end on the target. */
  readonly removesFromTarget?: readonly string[];
  /** Pushes or pulls the target, as far as the way is free. */
  readonly displacement?: {
    readonly direction: 'away' | 'toward';
    readonly distance: number;
  };
  /** Changes the hexagons of the area: a barricade, a trap. */
  readonly terrain?: CombatTerrainPlacement;
  /** More points in this turn, such as movement for a sprint. */
  readonly grants?: Partial<PointAmounts>;
  /** Tells the coordinator to stabilize the target. The rule itself is not part of combat. */
  readonly stabilizes?: boolean;
}

export interface CombatTerrainPlacement {
  readonly terrainId: TerrainId;
  readonly traversable: boolean;
  readonly movementCost: number;
  /** Rounds of the combat clock. Null for the rest of the combat. */
  readonly rounds: number | null;
}

/** What an item does in combat while it is equipped. Kept apart from the item, by its identifier. */
export interface CombatEquipmentDefinition {
  readonly itemId: string;
  readonly abilityIds: readonly string[];
  readonly damageTaken?: CombatDamageTaken;
}

/** What a technique does in combat. Who may use it is decided by the character system. */
export interface CombatTechniqueDefinition {
  readonly techniqueId: TechniqueId;
  readonly abilityId: string;
}

/** What a terrain does in combat, besides the cost of its tiles. Terrains can be left out. */
export interface CombatTerrainDefinition {
  readonly terrainId: TerrainId;
  readonly blocksSight?: boolean;
  /** Added to the defense of whoever stands there, for the attacks that `CombatRules.cover` names. */
  readonly cover?: number;
  /** For whoever enters, by moving or by being moved. */
  readonly effectsOnEntering?: readonly CombatEffectApplication[];
  /** Nobody can cross it in one move: the way ends here. */
  readonly endsMovement?: boolean;
}

/** Something in an arena that any adjacent participant can use. */
export interface CombatFeatureDefinition {
  readonly id: string;
  readonly coordinate: HexCoordinate;
  /** Its range begins at the feature. Cooldown and uses belong to the feature. */
  readonly abilityId: string;
}

export interface CombatArenaDefinition {
  readonly id: string;
  readonly tiles: readonly HexTile[];
  /** In the order of the participants of the request. */
  readonly characterSpawns: readonly HexCoordinate[];
  readonly enemySpawns: readonly HexCoordinate[];
  readonly features?: readonly CombatFeatureDefinition[];
}

/**
 * How an effect and an ability influence each other. Only for what modifiers of the effect cannot say,
 * because those are applied already. It matters for abilities that do damage.
 */
export interface CombatInteractionDefinition {
  readonly id: string;
  /** The definition of the effect that has to be active. */
  readonly effectId: string;
  readonly on: 'actor' | 'target';
  /** Only for this type of damage. */
  readonly damageType?: CombatDamageType;
  /** Added to the attack roll. */
  readonly attackModifier?: number;
  /** Combined with resistances. */
  readonly damagePercent?: number;
  /** Ends the effect when the ability hits. */
  readonly consumesEffect?: boolean;
  /** For the target, when the ability hits. */
  readonly effectsOnTarget?: readonly CombatEffectApplication[];
}

/** How an enemy judges what it could do. The highest sum wins; 0 or less is not worth doing. */
export interface CombatBehaviorDefinition {
  /** Whom to approach when nothing is within reach. */
  readonly approach: 'nearest' | 'weakest';
  readonly weights: {
    /** For each expected point of damage. */
    readonly damage: number;
    /** When the expected damage is enough to defeat. */
    readonly defeat: number;
    /** For each new effect. */
    readonly effect: number;
    /** For each expected point of healing. */
    readonly healing: number;
    /** For each expected point of damage to its own side, itself included. Subtracted. */
    readonly friendlyFire: number;
  };
}

/** Attribute modifiers follow the rule of the characters. The other numbers are final. */
export interface CombatEnemyDefinition {
  readonly id: string;
  readonly name: string;
  readonly attributes: AttributeValues;
  /** Skills that are left out are 0. */
  readonly skills: Readonly<Record<SkillId, number>>;
  readonly maximumHealth: number;
  readonly defense: number;
  readonly armor: number;
  readonly movementModifier: number;
  readonly actionModifier: number;
  readonly initiativeModifier: number;
  readonly damageTaken?: CombatDamageTaken;
  readonly abilityIds: readonly string[];
  readonly behavior: CombatBehaviorDefinition;
}

export interface CombatDefinitions {
  readonly abilities: readonly CombatAbilityDefinition[];
  /** What every character can do, whatever they carry. */
  readonly universalAbilityIds: readonly string[];
  readonly equipment: readonly CombatEquipmentDefinition[];
  readonly techniques: readonly CombatTechniqueDefinition[];
  readonly enemies: readonly CombatEnemyDefinition[];
  readonly terrains: readonly CombatTerrainDefinition[];
  readonly arenas: readonly CombatArenaDefinition[];
  readonly interactions: readonly CombatInteractionDefinition[];
}

/** Everything that the Game Design Document leaves open or provisional. There is no default. */
export interface CombatRules {
  readonly turns: CombatTurnConfig;
  readonly initiative: {
    readonly policy: InitiativePolicy;
    /** Who acts first with the same total. What is still equal keeps the order of the request. */
    readonly ties: 'characters-first' | 'enemies-first' | 'highest-modifier';
  };
  readonly attack: {
    /** One die. */
    readonly sides: number;
    /** Natural rolls up to this always miss. Null for none. */
    readonly missUpTo: number | null;
    /** Natural rolls from this always hit, and are critical. Null for none. */
    readonly criticalFrom: number | null;
    /** How many times the dice of the damage are rolled for a critical hit. */
    readonly criticalDice: number;
  };
  readonly damage: {
    /** The types that armor reduces. Each point of armor takes away one point of damage. */
    readonly armorReduces: readonly CombatDamageType[];
    readonly order: 'armor-first' | 'percentages-first';
    /** `multiply`: 50% and 150% give 75%. `add`: the differences to 100% add up, and give 100%. */
    readonly percentages: 'multiply' | 'add';
    readonly rounding: 'down' | 'up';
    /** For every hit, except when a percentage of 0 makes someone immune. */
    readonly minimum: number;
  };
  readonly movement: {
    readonly throughAllies: boolean;
    readonly throughEnemies: boolean;
  };
  readonly sight: {
    /** Terrain does when its definition says so. */
    readonly blockedByParticipants: boolean;
  };
  /** The attacks against which the terrain under the target protects. Empty for no cover. */
  readonly cover: readonly CombatAttackKind[];
  /** When the last of both sides fall at once. */
  readonly mutualDefeat: 'victory' | 'defeat';
}
