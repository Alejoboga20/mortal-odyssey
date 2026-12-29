/*
 * What the systems of the game say to each other: small, plain, JSON-compatible data. A system never
 * imports another one. It returns requests and events, and a coordinator passes them on.
 * Owners, examples and rules: docs/planning/GAMEPLAY_WAVE_2_CONTRACTS.md.
 */
import type { HexCoordinate } from '../board/index.js';
import type { CharacterId, CharacterModifier } from '../characters/index.js';
import type { ClockKind, RoundDuration, TurnParticipantId } from '../turns/index.js';

export const GAME_SYSTEMS = [
  'exploration',
  'combat',
  'construction',
  'encounters',
  'effects',
  'divine',
] as const;
export type GameSystem = (typeof GAME_SYSTEMS)[number];

/** What made something happen. Whoever caused it can find or undo it with the same value. */
export interface Cause {
  readonly system: GameSystem;
  /** Stable, and chosen by that system: a building, an ability use, an encounter, a wrath. */
  readonly id: string;
}

/** Who has an effect. Enemies only exist within one combat. */
export type EffectSubject =
  | { readonly kind: 'character'; readonly characterId: CharacterId }
  | {
      readonly kind: 'enemy';
      readonly combatId: string;
      readonly participantId: TurnParticipantId;
    };

/** Asks the effects system for one effect on one subject. Whether it stacks is that system's rule. */
export interface ApplyEffectRequest {
  readonly type: 'apply-effect';
  /** Becomes the identifier of the effect instance, so the same request cannot count twice. */
  readonly effectId: string;
  /** What the effect does. Defined in the content of the effects system. */
  readonly definitionId: string;
  readonly subject: EffectSubject;
  readonly cause: Cause;
  /** How long, from now. Null until it is removed. */
  readonly duration: { readonly clock: ClockKind; readonly rounds: number } | null;
}

/** Asks the effects system to end effects. Nothing that matches is not an error. */
export interface RemoveEffectsRequest {
  readonly type: 'remove-effects';
  readonly select:
    | { readonly by: 'effect'; readonly effectId: string }
    | { readonly by: 'cause'; readonly cause: Cause }
    | {
        readonly by: 'definition';
        readonly definitionId: string;
        readonly subject: EffectSubject;
      };
  readonly cause: Cause;
}

/**
 * Asks whoever owns the health of the subject to change it: the session for characters, combat for its
 * enemies. For periodic damage and healing. The amount is final: armor and resistance are not applied.
 */
export interface ChangeHealthRequest {
  readonly type: 'change-health';
  readonly subject: EffectSubject;
  /** Damage is negative. Never 0. */
  readonly amount: number;
  readonly cause: Cause;
}

/** Asks for a combat. Combat decides about arenas, placement, initiative and enemies' statistics. */
export interface StartCombatRequest {
  readonly type: 'start-combat';
  readonly combatId: string;
  readonly cause: Cause;
  /** Already eligible and willing: that is decided by whoever asks. */
  readonly characterIds: readonly CharacterId[];
  readonly enemies: readonly {
    readonly participantId: TurnParticipantId;
    readonly definitionId: string;
  }[];
  /** Of the combat content. */
  readonly arenaId: string;
}

export type TraversalEffect =
  | { readonly kind: 'open' }
  | { readonly kind: 'block' }
  /** Added to the cost of entering. A cost never goes below 0. */
  | { readonly kind: 'cost'; readonly amount: number };

/** Asks the session to change how tiles of the overworld can be entered. */
export interface ChangeTraversalRequest {
  readonly type: 'change-traversal';
  readonly changeId: string;
  readonly cause: Cause;
  readonly coordinates: readonly HexCoordinate[];
  readonly effect: TraversalEffect;
  /** Rounds of the world clock, from now. Null for something permanent, such as a bridge. */
  readonly rounds: number | null;
}

/** Asks the session to end every traversal change with this cause. */
export interface EndTraversalChangesRequest {
  readonly type: 'end-traversal-changes';
  readonly cause: Cause;
}

/** Wishes. Nothing has happened yet, and the owner of what they ask for can refuse. */
export type IntegrationRequest =
  | ApplyEffectRequest
  | RemoveEffectsRequest
  | ChangeHealthRequest
  | StartCombatRequest
  | ChangeTraversalRequest
  | EndTraversalChangesRequest;

/** Published by combat, once per combat. Rewards and story follow from it elsewhere. */
export interface CombatEndedEvent {
  readonly type: 'combat-ended';
  readonly combatId: string;
  /** That of the request, so that whoever asked recognizes it. */
  readonly cause: Cause;
  readonly outcome: 'victory' | 'defeat' | 'withdrawal';
  /** Completed rounds of the combat clock. */
  readonly rounds: number;
  readonly characterIds: readonly CharacterId[];
  readonly defeatedEnemyIds: readonly TurnParticipantId[];
}

export type BuildingPlace =
  | { readonly kind: 'settlement'; readonly siteId: string }
  | { readonly kind: 'field'; readonly coordinate: HexCoordinate };

interface OfBuilding {
  /** This building, not its kind. */
  readonly buildingId: string;
  /** The kind, such as a temple of one god. Of the construction content. */
  readonly definitionId: string;
  readonly place: BuildingPlace;
}

/** Published by construction: a new building at level 1, or an upgrade to a higher level. */
export interface BuildingCompletedEvent extends OfBuilding {
  readonly type: 'building-completed';
  readonly level: number;
}

/** Published by construction. The building no longer exists. */
export interface BuildingDemolishedEvent extends OfBuilding {
  readonly type: 'building-demolished';
}

/** Published by encounters and quests. */
export interface QuestMilestoneEvent {
  readonly type: 'quest-milestone-reached';
  readonly questId: string;
  readonly milestoneId: string;
  /** Only milestones of the main narrative raise the level: see `applyLevelMilestone`. */
  readonly line: 'main' | 'side';
  readonly characterIds: readonly CharacterId[];
}

/** Facts. They have happened, and nobody can refuse them. */
export type IntegrationEvent =
  CombatEndedEvent | BuildingCompletedEvent | BuildingDemolishedEvent | QuestMilestoneEvent;

export type IntegrationMessage = IntegrationRequest | IntegrationEvent;

/**
 * Whether a character can go on. Owned by the effects system. Enemies have none: combat decides when
 * they are defeated.
 */
export type CharacterCondition = 'able' | 'downed' | 'incapacitated';

/** What the effects system says about one subject now. Read it again after every change. */
export interface SubjectEffects {
  /** Always `able` for enemies. */
  readonly condition: CharacterCondition;
  /** Whether effects or the condition allow actions and movement. */
  readonly canAct: boolean;
  readonly canMove: boolean;
  /** For characters, the same as `SessionRules.modifiersOf`, so do not add them twice. */
  readonly modifiers: readonly CharacterModifier[];
  /** Of every active effect, for abilities that react to one, such as fire to oil. */
  readonly definitionIds: readonly string[];
}
export type EffectProvider = (subject: EffectSubject) => SubjectEffects;

/** How tiles of the overworld are changed now. Owned by the session. */
export interface TraversalChange extends Omit<ChangeTraversalRequest, 'type' | 'rounds'> {
  readonly duration: RoundDuration<'world'> | null;
}
