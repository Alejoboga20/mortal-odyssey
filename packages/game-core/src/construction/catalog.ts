import { isAttributeId, type CharacterCatalog } from '../characters/index.js';
import { parseTraversalEffect } from '../integration/parse.js';
import { validEntry } from '../inventory/entries.js';
import {
  getItemDefinition,
  isEquipment,
  type ItemCatalog,
  type ItemEntry,
} from '../inventory/index.js';
import {
  CHECK_OUTCOMES,
  parseSkillCheckSpecification,
  supportedOutcomes,
} from '../skill-checks/index.js';
import {
  CONSTRUCTION_CATEGORIES,
  type BuildingDefinition,
  type ConstructionCost,
  type ConstructionDefinitions,
  type ConstructionOutcome,
  type ConstructionPlan,
  type ConstructionSite,
  type CraftingOutput,
  type CraftingQuality,
  type CraftingRecipe,
} from './definitions.js';
import { assertDistinct, checkedId, checkedInteger } from './validation.js';

/** Definitions that were checked together. It holds Maps and is never saved. */
export interface ConstructionCatalog {
  readonly recipes: ReadonlyMap<string, CraftingRecipe>;
  readonly qualities: ReadonlyMap<string, CraftingQuality>;
  readonly buildings: ReadonlyMap<string, BuildingDefinition>;
  readonly sites: ReadonlyMap<string, ConstructionSite>;
}

interface Dependencies {
  readonly items: ItemCatalog;
  readonly characters: CharacterCatalog;
}

/**
 * @param dependencies The catalogs of the session: `SessionRules` can be passed as it is.
 * @throws RangeError or TypeError when a definition is invalid, repeated or refers to a missing one.
 */
export function createConstructionCatalog(
  definitions: ConstructionDefinitions,
  dependencies: Dependencies,
): ConstructionCatalog {
  const catalog: ConstructionCatalog = {
    recipes: byId(definitions.recipes, 'recipe'),
    qualities: byId(definitions.qualities, 'quality'),
    buildings: byId(definitions.buildings, 'building'),
    sites: byId(definitions.sites, 'site'),
  };
  for (const recipe of catalog.recipes.values()) checkRecipe(recipe, catalog, dependencies);
  for (const building of catalog.buildings.values()) checkBuilding(building, dependencies);
  for (const { id, categories = [] } of catalog.sites.values()) {
    for (const category of categories) {
      checkOption(category, CONSTRUCTION_CATEGORIES, `category of site "${id}"`);
    }
  }
  return catalog;
}

function checkRecipe(
  recipe: CraftingRecipe,
  { qualities }: ConstructionCatalog,
  dependencies: Dependencies,
): void {
  const what = `recipe "${recipe.id}"`;
  checkOption(recipe.location, ['anywhere', 'settlement'], `location of ${what}`);
  checkPlan(recipe, what, dependencies);
  for (const { result, outputs } of Object.values(recipe.outcomes)) {
    if ((result.kind === 'complete') !== (outputs !== undefined && outputs.length > 0)) {
      throw new RangeError(`Invalid ${what}: it has outputs exactly when it is completed`);
    }
    for (const output of outputs ?? []) checkOutput(output, qualities, what, dependencies);
  }
}

function checkOutput(
  output: CraftingOutput,
  qualities: ReadonlyMap<string, CraftingQuality>,
  what: string,
  { items, characters }: Dependencies,
): void {
  const { itemId, quantity, qualityId, modifiers = [] } = output;
  checkedInteger(quantity, `output of ${what}`, 1);
  if (qualityId !== undefined && !qualities.has(qualityId)) {
    throw new RangeError(`Unknown quality "${qualityId}" of ${what}`);
  }
  if (modifiers.length > 0 && !isEquipment(getItemDefinition(items, itemId))) {
    throw new RangeError(`Invalid ${what}: only equipment has modifiers`);
  }
  // The same check that delivering them makes, so that it cannot fail there.
  for (const entry of craftedItems([output], items, 'check')) validEntry(entry, items);
  for (const modifier of modifiers) {
    const isKnown =
      modifier.kind === 'attribute'
        ? isAttributeId(modifier.id)
        : modifier.kind !== 'skill' || characters.skills.has(modifier.id);
    if (!isKnown) throw new RangeError(`Unknown modifier of ${what}`);
  }
}

/** Internal. The items of some outputs. Instances are named after the project that made them. */
export function craftedItems(
  outputs: readonly CraftingOutput[],
  items: ItemCatalog,
  idPrefix: string,
): ItemEntry[] {
  let instances = 0;
  return outputs.flatMap(({ itemId, quantity, qualityId, modifiers }): ItemEntry[] => {
    const properties = qualityId === undefined ? {} : { properties: { quality: qualityId } };
    if (getItemDefinition(items, itemId).stackLimit !== null) {
      return [{ kind: 'stack', itemId, quantity, ...properties }];
    }
    return Array.from({ length: quantity }, (): ItemEntry => ({
      kind: 'instance',
      itemId,
      instanceId: `${idPrefix}:${++instances}`,
      ...properties,
      ...(modifiers && { modifiers }),
    }));
  });
}

function checkBuilding(building: BuildingDefinition, dependencies: Dependencies): void {
  const { id, category, placement, levels, demolition, terrainIds } = building;
  const what = `building "${id}"`;
  checkOption(category, CONSTRUCTION_CATEGORIES, `category of ${what}`);
  checkOption(placement, ['settlement', 'field'], `placement of ${what}`);
  if (category === 'temple' && placement !== 'settlement') {
    throw new RangeError(`Invalid ${what}: the collective temple belongs to the settlement`);
  }
  if (terrainIds && (placement !== 'field' || terrainIds.length === 0)) {
    throw new RangeError(`Invalid terrains of ${what}`);
  }
  if (levels.length === 0) throw new RangeError(`Invalid ${what}: it needs a level`);
  if (demolition) checkedInteger(demolition.actionPoints, `demolition of ${what}`, 0);
  for (const [index, level] of levels.entries()) {
    const which = `level ${index + 1} of ${what}`;
    checkPlan(level, which, dependencies);
    for (const capability of level.capabilities) checkedId(capability, `capability of ${which}`);
    assertDistinct(level.capabilities, `capability of ${which}`);
    if (level.assetId !== undefined) checkedId(level.assetId, `asset of ${which}`);
    if (level.traversal) {
      if (placement !== 'field') {
        throw new RangeError(`Invalid ${which}: only field structures change traversal`);
      }
      parseTraversalEffect(level.traversal);
    }
  }
}

function checkPlan(plan: ConstructionPlan, what: string, { items, characters }: Dependencies) {
  const {
    cost,
    work,
    skillId,
    attributeId,
    difficulty,
    policy,
    facilities,
    affinities = [],
  } = plan;
  checkCost(cost, what, items);
  checkedInteger(work.sessions, `sessions of ${what}`, 1);
  checkedInteger(work.actionPoints, `action points of ${what}`, 0);
  if (work.sessionsPerRound !== null) {
    checkedInteger(work.sessionsPerRound, `sessions per round of ${what}`, 1);
  }
  if (!characters.skills.has(skillId)) throw new RangeError(`Unknown skill of ${what}`);
  if (attributeId !== undefined && !isAttributeId(attributeId)) {
    throw new RangeError(`Unknown attribute of ${what}`);
  }
  // Checks the difficulty and the policy, for the die that the session rolls.
  parseSkillCheckSpecification({
    checkId: 'check',
    dice: { count: 1, sides: 20 },
    difficulty,
    modifiers: [],
    policy,
  });
  for (const facility of facilities) checkedId(facility, `facility of ${what}`);
  for (const { professionId, materialPercent } of affinities) {
    if (!characters.professions.has(professionId)) {
      throw new RangeError(`Unknown profession of ${what}`);
    }
    checkedInteger(materialPercent, `affinity of ${what}`, 0);
  }
  assertDistinct(
    affinities.map(({ professionId }) => professionId),
    `affinity of ${what}`,
  );
  if (typeof plan.essential !== 'boolean') {
    throw new RangeError(`Invalid ${what}: it must say whether it is essential`);
  }

  const supported = supportedOutcomes(policy);
  for (const outcome of CHECK_OUTCOMES) {
    const consequence = plan.outcomes[outcome];
    if (supported.includes(outcome) !== (consequence !== undefined)) {
      throw new RangeError(`The outcomes of ${what} do not match its policy: ${outcome}`);
    }
    if (!consequence) continue;
    const which = `${outcome} of ${what}`;
    checkOutcome(consequence, plan, which, items);
    // What these words mean is confirmed: GDD section 08. A partial success can be either.
    const isComplete = consequence.result.kind === 'complete';
    if (outcome !== 'partial-success' && isComplete !== outcome.endsWith('success')) {
      throw new RangeError(`Invalid ${which}: only a success achieves the goal`);
    }
  }
}

function checkOutcome(
  { result, additionalCost, returnedPercent, effects = [], recoveryIds = [] }: ConstructionOutcome,
  { work, essential }: ConstructionPlan,
  what: string,
  items: ItemCatalog,
): void {
  checkOption(result.kind, ['complete', 'continue', 'end'], `result of ${what}`);
  if (result.kind === 'continue') {
    checkedInteger(result.sessions, `sessions of ${what}`, 1, work.sessions);
  }
  if (result.kind === 'end') {
    if (typeof result.reattempt !== 'boolean') throw new RangeError(`Invalid reattempt of ${what}`);
    if (essential && recoveryIds.length === 0) {
      throw new RangeError(`Invalid ${what}: something essential needs a way to recover`);
    }
  }
  if (additionalCost) checkCost(additionalCost, what, items);
  if (returnedPercent !== undefined) {
    // More than was paid would create resources.
    checkedInteger(returnedPercent, `returned materials of ${what}`, 0, 100);
    if (result.kind === 'continue') {
      throw new RangeError(`Invalid ${what}: materials return when the attempt is over`);
    }
  }
  for (const { definitionId, rounds } of effects) {
    checkedId(definitionId, `effect of ${what}`);
    if (rounds !== null) checkedInteger(rounds, `rounds of ${what}`, 1);
  }
  for (const id of recoveryIds) checkedId(id, `recovery of ${what}`);
}

function checkCost(
  { materials, drachmas = 0 }: ConstructionCost,
  what: string,
  items: ItemCatalog,
) {
  for (const { itemId, quantity } of materials) {
    if (getItemDefinition(items, itemId).stackLimit === null) {
      throw new RangeError(`Invalid cost of ${what}: "${itemId}" is not stackable`);
    }
    checkedInteger(quantity, `cost of ${what}`, 1);
  }
  assertDistinct(
    materials.map(({ itemId }) => itemId),
    `material of ${what}`,
  );
  checkedInteger(drachmas, `Drachmas of ${what}`, 0);
}

function checkOption<T>(value: T, options: readonly T[], what: string): void {
  if (!options.includes(value)) throw new RangeError(`Invalid ${what}: ${String(value)}`);
}

function byId<T extends { readonly id: string }>(
  definitions: readonly T[],
  what: string,
): ReadonlyMap<string, T> {
  for (const { id } of definitions) checkedId(id, what);
  assertDistinct(
    definitions.map(({ id }) => id),
    what,
  );
  return new Map(definitions.map((definition) => [definition.id, definition]));
}
