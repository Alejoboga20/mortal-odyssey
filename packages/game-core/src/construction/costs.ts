import { getPartyCharacter, type CharacterId } from '../characters/index.js';
import { checkSpecification, type CharacterCheck, type GameSession } from '../session/index.js';
import { calculateOutcomeProbabilities, type CheckProbabilities } from '../skill-checks/index.js';
import type {
  ConstructionCost,
  ConstructionMaterial,
  ConstructionOutcome,
  ConstructionPlan,
} from './definitions.js';
import type {
  ConstructionContext,
  ConstructionCostMultiplier,
  ConstructionRules,
} from './types.js';
import { assertDistinct, checkedInteger } from './validation.js';

/** Before anything is paid or rolled: what a plan costs this character now, and its chances. */
export interface ConstructionPreview {
  readonly cost: ConstructionCost;
  readonly probabilities: CheckProbabilities;
}

/** @param plan A recipe, or a level of a building. */
export function previewConstruction(
  session: GameSession,
  characterId: CharacterId,
  plan: ConstructionPlan,
  rules: ConstructionRules,
  context: ConstructionContext,
): ConstructionPreview {
  const check = checkOf(plan, characterId, 'preview');
  return {
    cost: effectiveCost(session, characterId, plan, plan.cost, rules, context),
    probabilities: calculateOutcomeProbabilities(checkSpecification(session, check, rules.session)),
  };
}

/** Internal. */
export const checkOf = (
  { skillId, attributeId, difficulty, policy }: ConstructionPlan,
  characterId: CharacterId,
  checkId: string,
): CharacterCheck => ({
  checkId,
  characterId,
  skillId,
  ...(attributeId && { attributeId }),
  difficulty,
  policy,
});

/**
 * Internal. A cost after the affinity of the character's profession and all multipliers. Each amount
 * is rounded once, at the end.
 *
 * @throws RangeError when a multiplier is invalid or repeated.
 */
export function effectiveCost(
  { party }: GameSession,
  characterId: CharacterId,
  { affinities = [] }: ConstructionPlan<ConstructionOutcome>,
  { materials, drachmas = 0 }: ConstructionCost,
  { costRounding }: ConstructionRules,
  { costMultipliers }: ConstructionContext,
): Required<ConstructionCost> {
  assertDistinct(
    costMultipliers.map(({ id }) => id),
    'cost multiplier',
  );
  const { professionId } = getPartyCharacter(party, characterId);
  const affinity = affinities.find((each) => each.professionId === professionId);
  const percentsOf = (target: ConstructionCostMultiplier['target']) =>
    costMultipliers
      .filter((multiplier) => multiplier.target === target)
      .map(({ id, percent }) => checkedInteger(percent, `cost multiplier "${id}"`, 0));

  const ofMaterials = [affinity?.materialPercent ?? 100, ...percentsOf('materials')];
  return {
    materials: materials.flatMap(({ itemId, quantity }) =>
      someOf(itemId, scale(quantity, ofMaterials, costRounding)),
    ),
    drachmas: scale(drachmas, percentsOf('drachmas'), costRounding),
  };
}

/** Exact: fractions such as 0.1 would sometimes round up one unit too many. */
function scale(
  amount: number,
  percents: readonly number[],
  rounding: ConstructionRules['costRounding'],
): number {
  const numerator = percents.reduce(
    (product, percent) => product * BigInt(percent),
    BigInt(amount),
  );
  const denominator = 100n ** BigInt(percents.length);
  const scaled = (numerator + (rounding === 'up' ? denominator - 1n : 0n)) / denominator;
  return checkedInteger(Number(scaled), 'cost', 0, Number.MAX_SAFE_INTEGER);
}

/** Internal. Rounded down, so that nothing is created. */
export const shareOf = (
  materials: readonly ConstructionMaterial[],
  percent: number,
): readonly ConstructionMaterial[] =>
  materials.flatMap(({ itemId, quantity }) => someOf(itemId, scale(quantity, [percent], 'down')));

/** Internal. */
export function joinMaterials(
  ...lists: readonly (readonly ConstructionMaterial[])[]
): readonly ConstructionMaterial[] {
  const totals = new Map<string, number>();
  for (const { itemId, quantity } of lists.flat()) {
    totals.set(itemId, (totals.get(itemId) ?? 0) + quantity);
  }
  return Array.from(totals, ([itemId, quantity]) => ({ itemId, quantity }));
}

const someOf = (itemId: string, quantity: number): ConstructionMaterial[] =>
  quantity > 0 ? [{ itemId, quantity }] : [];
