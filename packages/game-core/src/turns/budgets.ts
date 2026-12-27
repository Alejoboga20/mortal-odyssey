import type { InsufficientPoints } from './types.js';
import { checkedInteger } from './validation.js';

/** Points of one kind. Integers with 0 <= remaining <= capacity. */
export interface PointBudget {
  readonly capacity: number;
  readonly remaining: number;
}

/**
 * Two budgets that never pay for each other. Only `changeBudgets` can take from one and give to the
 * other.
 */
export interface TurnBudgets {
  readonly movement: PointBudget;
  readonly action: PointBudget;
}

/** Points of both kinds, such as a cost. Integers that are not negative. */
export interface PointAmounts {
  readonly movement: number;
  readonly action: number;
}

export type BudgetResult =
  { readonly ok: true; readonly budgets: TurnBudgets } | InsufficientPoints;

/** Full budgets. @throws RangeError when a capacity is not a valid number of points. */
export function createTurnBudgets(capacities: PointAmounts): TurnBudgets {
  const { movement, action } = checkedAmounts(capacities);
  return {
    movement: { capacity: movement, remaining: movement },
    action: { capacity: action, remaining: action },
  };
}

/** @throws RangeError when the cost is not a valid number of points. */
export function canAffordPoints(budgets: TurnBudgets, cost: Partial<PointAmounts>): boolean {
  return payPoints(budgets, cost).ok;
}

/**
 * Pays a cost of either or both kinds: all of it, or nothing.
 *
 * @throws RangeError when the cost is not a valid number of points.
 */
export function payPoints(budgets: TurnBudgets, cost: Partial<PointAmounts>): BudgetResult {
  const { movement, action } = checkedAmounts(cost);
  const missing = {
    movement: Math.max(0, movement - budgets.movement.remaining),
    action: Math.max(0, action - budgets.action.remaining),
  };
  if (missing.movement > 0 || missing.action > 0) {
    return { ok: false, reason: 'insufficient-points', missing };
  }
  return {
    ok: true,
    budgets: mapBudgets(budgets, ({ capacity, remaining }, kind) => ({
      capacity,
      remaining: remaining - (kind === 'movement' ? movement : action),
    })),
  };
}

/** Gives back spent points, up to the capacity. @throws RangeError when an amount is invalid. */
export function restorePoints(budgets: TurnBudgets, amounts: Partial<PointAmounts>): TurnBudgets {
  const checked = checkedAmounts(amounts);
  return mapBudgets(budgets, ({ capacity, remaining }, kind) => ({
    capacity,
    remaining: Math.min(capacity, remaining + checked[kind]),
  }));
}

/** Adds points and capacity until the budgets are replaced. @throws RangeError as above. */
export function grantPoints(budgets: TurnBudgets, amounts: Partial<PointAmounts>): TurnBudgets {
  const checked = checkedAmounts(amounts);
  return mapBudgets(budgets, ({ capacity, remaining }, kind) => ({
    capacity: capacity + checked[kind],
    remaining: remaining + checked[kind],
  }));
}

export function checkedAmounts({ movement = 0, action = 0 }: Partial<PointAmounts>): PointAmounts {
  return {
    movement: checkedInteger('movement points', movement, 0),
    action: checkedInteger('action points', action, 0),
  };
}

function mapBudgets(
  { movement, action }: TurnBudgets,
  change: (budget: PointBudget, kind: keyof TurnBudgets) => PointBudget,
): TurnBudgets {
  return { movement: change(movement, 'movement'), action: change(action, 'action') };
}
