import type {
  AttributeId,
  CharacterModifierSource,
  CharacterModifierTarget,
  ContentMetadata,
  ProfessionId,
  SkillId,
} from '../characters/index.js';
import type { CharacterCondition, EffectSubject } from '../integration/index.js';
import type { ItemCost } from '../session/index.js';
import type { CheckOutcome, OutcomePolicy } from '../skill-checks/index.js';
import type { ClockKind } from '../turns/index.js';

/*
 * The shape of the content of this system. Everything is plain, JSON-compatible data. Pass it to
 * `createEffectsRules`, which checks it. Rules and examples: docs/STATUS_EFFECT_SYSTEM.md.
 */

export type EffectDefinitionId = string;

/** For content and for choosing what a treatment is good for. */
export const EFFECT_CATEGORIES = ['status', 'blessing', 'curse', 'injury', 'disease'] as const;
export type EffectCategory = (typeof EFFECT_CATEGORIES)[number];

/** Equipment, techniques and the environment are supplied by others. */
export const EFFECT_MODIFIER_SOURCES = [
  'status-effect',
  'injury',
  'fatigue',
  'divine-favor',
  'temple-blessing',
  'divine-wrath',
] as const satisfies readonly CharacterModifierSource[];
export type EffectModifierSource = (typeof EFFECT_MODIFIER_SOURCES)[number];

export interface EffectModifier {
  readonly target: CharacterModifierTarget;
  /** Of one stack. An integer other than 0. */
  readonly value: number;
}

export interface EffectRestrictions {
  readonly action?: boolean;
  readonly movement?: boolean;
}

/** A change of health that repeats on the clock of the effect. */
export interface EffectTick {
  /** Of one stack, and final. Damage is negative. Never 0. */
  readonly amount: number;
  /**
   * - `round`: when a round of the clock is completed. An effect of N rounds ticks N times.
   * - `turn-start`, `turn-end`: in the own turn of the subject. An effect that arrives after that
   *   moment of the round ticks once less, and a turn that is skipped does not tick.
   */
  readonly at: 'round' | 'turn-start' | 'turn-end';
}

/**
 * How long applications last that count as one effect:
 *
 * - `longest`: until the last of them would end.
 * - `latest`: as long as the newest, even if that is shorter.
 */
export type EffectRefresh = 'longest' | 'latest';

/** What happens when a subject already has the effect. */
export type EffectStacking =
  /** The new one is ignored. */
  | { readonly kind: 'unique' }
  /** Counts once, however often it is applied. */
  | { readonly kind: 'refresh'; readonly refresh: EffectRefresh }
  /** Each counts, and all end together. Applications above the maximum only refresh. */
  | { readonly kind: 'stacks'; readonly maximum: number; readonly refresh: EffectRefresh }
  /** Each counts and ends by itself. */
  | { readonly kind: 'independent' }
  /**
   * Of all effects of a family, a subject has one. A new one replaces it, unless the active one has
   * a higher rank: then the new one is ignored.
   */
  | { readonly kind: 'replace'; readonly family: string; readonly rank: number };

/** Units of treatment after which an effect ends. All of them are needed. */
export interface EffectTreatment {
  readonly rest: number;
  /** Medical, or religious for a curse: whatever the procedure is. */
  readonly care: number;
}

export interface EffectDefinition {
  readonly id: EffectDefinitionId;
  readonly name: string;
  readonly category: EffectCategory;
  readonly subjects: readonly EffectSubject['kind'][];
  /** The durations with which it can be requested. */
  readonly durations: readonly (ClockKind | 'until-removed')[];
  readonly stacking: EffectStacking;
  /**
   * Who can end it with `remove-effects`: anyone, or only the system that caused it. Treatment and
   * the end of a combat are apart from this.
   */
  readonly removal: 'anyone' | 'cause-system';
  readonly source: EffectModifierSource;
  readonly modifiers?: readonly EffectModifier[];
  readonly prevents?: EffectRestrictions;
  readonly tick?: EffectTick;
  /** Without it, no recovery ends the effect. */
  readonly treatment?: EffectTreatment;
  readonly metadata: ContentMetadata;
}

/** What a character is when it is not `able`. */
export type LostCondition = Exclude<CharacterCondition, 'able'>;

/** What health of 0 means. The design leaves most of it open, so there is no default. */
export interface EffectsConditionPolicy {
  readonly zeroHealth: { readonly exploration: LostCondition; readonly combat: LostCondition };
  /**
   * Rounds in which a downed character can be stabilized, before being incapacitated. World rounds
   * in exploration and combat rounds in combat. Null for no limit.
   */
  readonly rescueRounds: {
    readonly exploration: number | null;
    readonly combat: number | null;
  };
  /** What becomes of someone who is downed and not stabilized when the combat ends. */
  readonly afterCombat: LostCondition;
  /** Who is able again as soon as something gives them health. */
  readonly healingRevives: readonly LostCondition[];
}

export interface FatigueStage {
  /** The lowest fatigue of this stage. The highest stage that is reached applies, alone. */
  readonly from: number;
  readonly modifiers?: readonly EffectModifier[];
  readonly prevents?: EffectRestrictions;
}

export interface FatigueRules {
  readonly maximum: number;
  /** From the lowest to the highest. */
  readonly stages: readonly FatigueStage[];
}

/** `stabilized` is someone who is downed and no longer in danger. */
export const RECOVERY_PATIENTS = ['able', 'downed', 'stabilized', 'incapacitated'] as const;
export type RecoveryPatient = (typeof RECOVERY_PATIENTS)[number];

export interface RecoveryCheck {
  readonly skillId: SkillId;
  readonly attributeId?: AttributeId;
  readonly difficulty: number;
  readonly policy: OutcomePolicy;
  /** Advantages besides those of skill and attributes. */
  readonly professionModifiers?: Readonly<Record<ProfessionId, number>>;
}

export interface RecoveryResult {
  /** `able` needs health. `stabilized` is only for the downed, and gives none. */
  readonly condition?: 'able' | 'stabilized';
  /** Requested from the session. Positive. */
  readonly health?: number;
  /** Added to the fatigue. Negative to recover. */
  readonly fatigue?: number;
  /** Advances the treatment of effects: every one of the categories, or the one of the command. */
  readonly treats?: {
    readonly categories: readonly EffectCategory[];
    readonly scope: 'all' | 'chosen';
    readonly rest?: number;
    readonly care?: number;
  };
  /** New effects on the patient, such as an injury. World rounds, or null until removed. */
  readonly applies?: readonly {
    readonly definitionId: EffectDefinitionId;
    readonly rounds: number | null;
  }[];
}

/** One way to recover: stabilizing, treating, resting. */
export interface RecoveryProcedure {
  readonly id: string;
  readonly name: string;
  readonly patients: readonly RecoveryPatient[];
  /**
   * `facility`: the patient goes there by themselves, and is helped even when unable to act.
   * Otherwise whoever performs it must be able to act.
   */
  readonly performer: 'self' | 'other' | 'anyone' | 'facility';
  /** Null when every profession may do it. */
  readonly professionIds: readonly ProfessionId[] | null;
  /** Must be among the facilities that the caller says are available. Null when none is needed. */
  readonly facilityId: string | null;
  /** While exploring. In combat, the combat system charges its own points. */
  readonly actionPoints: number;
  /** Paid by the performer, whatever the outcome. */
  readonly cost: (ItemCost & { readonly source: 'inventory' | 'storage' }) | null;
  /** World rounds until the same patient can have it again. Null for no limit. */
  readonly everyRounds: number | null;
  readonly check: RecoveryCheck | null;
  /** One for every outcome of the policy, or only `success` without a check. */
  readonly results: Readonly<Partial<Record<CheckOutcome, RecoveryResult>>>;
  readonly metadata: ContentMetadata;
}

export interface EffectsDefinitions {
  readonly effects: readonly EffectDefinition[];
  readonly procedures: readonly RecoveryProcedure[];
  readonly conditions: EffectsConditionPolicy;
  readonly fatigue: FatigueRules;
}
