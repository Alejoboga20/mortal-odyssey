import type { DiceRollResult, DiceSpec } from '../dice/index.js';

/** From worst to best. */
export const CHECK_OUTCOMES = [
  'critical-failure',
  'failure',
  'partial-success',
  'success',
  'critical-success',
] as const;

/** What a check produced. What happens because of it belongs to the system that asked. */
export type CheckOutcome = (typeof CHECK_OUTCOMES)[number];

/**
 * Where a modifier comes from. Only `attribute` and `skill` are read, to give them their own
 * subtotals. The others are information for whoever explains the roll.
 */
export const CHECK_MODIFIER_SOURCES = [
  'attribute',
  'skill',
  'profession',
  'equipment',
  'divine-favor',
  'temple-blessing',
  'divine-wrath',
  'injury',
  'fatigue',
  'status-effect',
  'environment',
  'assistance',
  'other',
] as const;

export type CheckModifierSource = (typeof CHECK_MODIFIER_SOURCES)[number];

/** A number that its owner has already worked out. */
export interface CheckModifier {
  /** Unique within a check. */
  readonly id: string;
  readonly source: CheckModifierSource;
  /** Carried to the result and never read. A translation key keeps the interface localizable. */
  readonly label: string;
  /** An integer up to `MAX_CHECK_VALUE` either way. */
  readonly value: number;
}

/** How modifiers combine. `additive`: every one counts, in full. The only policy so far. */
export type ModifierStacking = 'additive';

export interface CheckModifierBreakdown {
  readonly stacking: ModifierStacking;
  /** Every modifier, zeros included, in the order supplied. */
  readonly entries: readonly CheckModifier[];
  /** The sum of the entries with source `attribute`; 0 when there are none. */
  readonly attribute: number;
  /** The sum of the entries with source `skill`; 0 when there are none. */
  readonly skill: number;
  /** The sum of all the other entries. */
  readonly additional: number;
  readonly total: number;
}

/**
 * - `always`: the natural roll decides, whatever the total.
 * - `with-qualifying-total`: the total must reach the same side by itself. A critical success needs
 *   a success, and a critical failure needs a failure, for which a partial success is not enough.
 *   Otherwise the total decides.
 */
export type CriticalCondition = 'always' | 'with-qualifying-total';

export interface CriticalSuccessRule {
  /** The lowest natural roll that qualifies. From 2 to the sides of the die. */
  readonly naturalAtLeast: number;
  readonly condition: CriticalCondition;
}

export interface CriticalFailureRule {
  /** The highest natural roll that qualifies. From 1 to one less than the sides of the die. */
  readonly naturalAtMost: number;
  readonly condition: CriticalCondition;
}

export interface PartialSuccessRule {
  /** The largest number of points below the difficulty that still counts. At least 1. */
  readonly maxShortfall: number;
}

/**
 * Which outcomes a check can have, and when. Success and failure always exist. The others exist
 * when their rule does: null disables one, and has to be written.
 */
export interface OutcomePolicy {
  readonly id: string;
  readonly criticalFailure: CriticalFailureRule | null;
  readonly partialSuccess: PartialSuccessRule | null;
  readonly criticalSuccess: CriticalSuccessRule | null;
}

/** Everything that decides a check, except the roll. Plain, JSON-compatible data. */
export interface SkillCheckSpecification {
  readonly checkId: string;
  /** One die, without a modifier of its own: every modifier must appear in `modifiers`. */
  readonly dice: DiceSpec;
  /** The total needed for a success. An integer up to `MAX_CHECK_VALUE` either way. */
  readonly difficulty: number;
  readonly modifiers: readonly CheckModifier[];
  /** Default `additive`. */
  readonly stacking?: ModifierStacking;
  readonly policy: OutcomePolicy;
}

/** A resolved check and all that led to it. Plain, frozen, JSON-compatible data. */
export interface SkillCheckResult {
  readonly checkId: string;
  readonly dice: DiceRollResult;
  /** The die before modifiers. */
  readonly naturalRoll: number;
  readonly modifiers: CheckModifierBreakdown;
  /** `naturalRoll + modifiers.total`. Can be zero or negative. */
  readonly total: number;
  readonly difficulty: number;
  /** `total - difficulty`. Zero is a success. */
  readonly margin: number;
  readonly outcome: CheckOutcome;
  /** `natural-roll` when a critical rule applied, even if the total agreed with it. */
  readonly decidedBy: 'natural-roll' | 'total';
  readonly policy: OutcomePolicy;
}

/** Exact chances of a check, before rolling. Plain, frozen, JSON-compatible data. */
export interface CheckProbabilities {
  readonly checkId: string;
  /** What the policy allows, from worst to best. Tells "impossible here" from "disabled". */
  readonly supportedOutcomes: readonly CheckOutcome[];
  /** Equally likely natural rolls. */
  readonly possibleRolls: number;
  /** How many of them give each outcome. Integers that add up to `possibleRolls`. */
  readonly rollsByOutcome: Readonly<Record<CheckOutcome, number>>;
  /** From 0 to 1. Disabled outcomes are 0. */
  readonly byOutcome: Readonly<Record<CheckOutcome, number>>;
  /** Success or critical success. */
  readonly fullSuccess: number;
  readonly partialSuccess: number;
  /** Failure or critical failure. */
  readonly anyFailure: number;
}
