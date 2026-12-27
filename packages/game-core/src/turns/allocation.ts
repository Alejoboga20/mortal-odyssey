import { rollDice, sumOf, type DiceRollResult, type DiceSpec } from '../dice/index.js';
import type { RandomSource } from '../random/index.js';
import { checkedInteger, checkedText, MAX_TURN_POINTS } from './validation.js';

/** A bonus or penalty that another system has already resolved. */
export interface TurnModifier {
  /** Where it comes from, for display and history. The engine attaches no meaning to it. */
  readonly source: string;
  readonly amount: number;
}

/** A temporary cap, such as 0 for something that prevents all movement. */
export interface PointRestriction {
  readonly source: string;
  readonly maximum: number;
}

export interface PointLimits {
  readonly minimum?: number;
  readonly maximum?: number;
}

/** The same points every turn. Plain data. */
export interface FixedPointPolicy {
  readonly id: string;
  readonly points: number;
  readonly limits?: PointLimits;
}

/** Points from dice, rolled once when the turn starts. Plain data. */
export interface RolledPointPolicy {
  readonly id: string;
  readonly dice: DiceSpec;
  readonly limits?: PointLimits;
}

/** What changes the result of a policy for one participant in one turn. */
export interface PointAdjustments {
  readonly modifiers?: readonly TurnModifier[];
  readonly restrictions?: readonly PointRestriction[];
}

/** How many points a turn begins with, and why. Plain JSON-compatible data. */
export interface PointAllocation {
  readonly policyId: string;
  /** Null when the points are fixed. */
  readonly roll: DiceRollResult | null;
  /** The total of the roll, or the fixed points. */
  readonly base: number;
  readonly modifiers: readonly TurnModifier[];
  /** Those of the policy. */
  readonly limits: PointLimits;
  readonly restrictions: readonly PointRestriction[];
  /**
   * `base` plus the modifiers, within the limits, then within every restriction, and at least 0
   * because no budget can be negative.
   */
  readonly points: number;
}

/** @throws RangeError when the policy or an adjustment is invalid. */
export function allocateFixedPoints(
  policy: FixedPointPolicy,
  adjustments: PointAdjustments = {},
): PointAllocation {
  const base = checkedInteger('points of the policy', policy.points, 0);
  return resolve({ ...checkedInputs(policy, adjustments), roll: null, base });
}

/**
 * Rolls the dice of the policy once.
 *
 * @throws RangeError when the policy or an adjustment is invalid, before drawing anything.
 */
export function allocateRolledPoints(
  policy: RolledPointPolicy,
  adjustments: PointAdjustments,
  random: RandomSource,
): PointAllocation {
  const inputs = checkedInputs(policy, adjustments);
  const roll = rollDice(random, policy.dice);
  return resolve({ ...inputs, roll, base: roll.total });
}

export function resolve(inputs: Omit<PointAllocation, 'points'>): PointAllocation {
  const { base, modifiers, limits, restrictions } = inputs;
  const total = base + totalOf(modifiers);
  const limited = Math.min(Math.max(total, limits.minimum ?? 0), limits.maximum ?? Infinity);
  const points = Math.min(limited, ...restrictions.map(({ maximum }) => maximum));
  return { ...inputs, points };
}

export const totalOf = (modifiers: readonly TurnModifier[]): number =>
  sumOf(modifiers.map(({ amount }) => amount));

/** Copies, so that nobody can change them later. @throws RangeError when one is invalid. */
export function checkedModifiers(modifiers: readonly TurnModifier[]): TurnModifier[] {
  return modifiers.map(({ source, amount }) => ({
    source: checkedText('source of a modifier', source),
    amount: checkedInteger('modifier', amount, -MAX_TURN_POINTS),
  }));
}

/** @throws RangeError when one is invalid. */
export function checkedRestrictions(restrictions: readonly PointRestriction[]): PointRestriction[] {
  return restrictions.map(({ source, maximum }) => ({
    source: checkedText('source of a restriction', source),
    maximum: checkedInteger('restriction', maximum, 0),
  }));
}

/** @throws RangeError when a limit is invalid or they contradict each other. */
export function checkedLimits({ minimum, maximum }: PointLimits): PointLimits {
  const limits = {
    ...(minimum !== undefined && { minimum: checkedInteger('minimum', minimum, 0) }),
    ...(maximum !== undefined && { maximum: checkedInteger('maximum', maximum, 0) }),
  };
  if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
    throw new RangeError(`The minimum (${minimum}) must not exceed the maximum (${maximum})`);
  }
  return limits;
}

function checkedInputs(
  { id, limits = {} }: { readonly id: string; readonly limits?: PointLimits },
  { modifiers = [], restrictions = [] }: PointAdjustments,
) {
  return {
    policyId: checkedText('policy identifier', id),
    modifiers: checkedModifiers(modifiers),
    limits: checkedLimits(limits),
    restrictions: checkedRestrictions(restrictions),
  };
}
