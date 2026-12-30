import { hexCoordinate, hexKey } from '../board/index.js';
import type { CharacterCatalog } from '../characters/index.js';
import { totalModifiers } from '../characters/modifiers.js';
import { parseCause, parseTraversalEffect } from '../integration/parse.js';
import { getItemDefinition, type ItemCatalog } from '../inventory/index.js';
import type { ItemCost } from '../session/index.js';
import {
  parseSkillCheckSpecification,
  supportedOutcomes,
  type CheckOutcome,
} from '../skill-checks/index.js';
import {
  DIVINE_COST_CATEGORIES,
  DIVINE_PLACE_KINDS,
  WRATH_PARTS,
  type AppeasementDefinition,
  type DeityDefinition,
  type DeityId,
  type DivineAct,
  type DivineBenefit,
  type DivineConsequence,
  type DivineCostChange,
  type DivineDefinitions,
  type DivineLimit,
  type DivineOutcome,
  type DivineReward,
  type DivineRules,
  type InterventionDefinition,
  type OfferingDefinition,
  type WrathDefinition,
  type WrathPart,
} from './definitions.js';
import {
  assertDistinct,
  invalid,
  readDefinitionId,
  readId,
  readInteger,
  readOneOf,
  readText,
} from './validation.js';

interface OfDeity<Definition> {
  readonly deity: DeityDefinition;
  readonly definition: Definition;
}

/**
 * Definitions that were checked together. Every divine operation receives one. It holds Maps and is
 * never saved.
 */
export interface DivineCatalog {
  readonly rules: DivineRules;
  readonly deities: ReadonlyMap<DeityId, DeityDefinition>;
  readonly offerings: ReadonlyMap<string, OfDeity<OfferingDefinition>>;
  readonly interventions: ReadonlyMap<string, OfDeity<InterventionDefinition>>;
  readonly appeasements: ReadonlyMap<string, OfDeity<AppeasementDefinition>>;
  /** By the definition of the building. */
  readonly temples: ReadonlyMap<string, DeityDefinition>;
  readonly rewards: readonly DivineReward[];
  /**
   * Every definition of the effects system that something here names. Whoever puts the systems
   * together can compare them with its content.
   */
  readonly effectDefinitionIds: ReadonlySet<string>;
}

/** What the definitions refer to. `SessionRules` has both. */
interface KnownContent {
  readonly characters: CharacterCatalog;
  readonly items: ItemCatalog;
}

/** @throws RangeError when a definition is invalid, repeated or refers to something that is missing. */
export function createDivineCatalog(
  { rules, deities, rewards }: DivineDefinitions,
  known: KnownContent,
): DivineCatalog {
  checkRules(rules);
  const byId = new Map(deities.map((deity) => [readDefinitionId(deity.id, 'deity id'), deity]));
  if (byId.size !== deities.length) invalid('deities', 'one is repeated');
  for (const deity of deities) checkDeity(deity, rules, known);
  assertDistinct(
    rewards.map(({ id }) => readDefinitionId(id, 'reward id')),
    'divine rewards',
  );
  for (const reward of rewards) checkReward(reward, byId);

  return {
    rules,
    deities: byId,
    offerings: collect(deities, 'offerings', ({ offerings }) => offerings),
    interventions: collect(deities, 'interventions', ({ interventions }) => interventions),
    appeasements: collect(deities, 'appeasements', ({ appeasements }) => appeasements),
    temples: templesOf(deities),
    rewards,
    effectDefinitionIds: new Set(deities.flatMap(effectIdsOf)),
  };
}

/** @throws RangeError when the catalog has no such god. */
export function getDeity(catalog: DivineCatalog, deityId: DeityId): DeityDefinition {
  return catalog.deities.get(deityId) ?? invalid('deity', `"${deityId}" is unknown`);
}

/** Which lasting parts a wrath has. */
export function wrathParts({
  consequences,
  enemyEffectIds = [],
  costChanges = [],
}: WrathDefinition): readonly WrathPart[] {
  const has: Record<WrathPart, boolean> = {
    effects: enemyEffectIds.length > 0 || consequences.some(({ kind }) => kind === 'effect'),
    traversal: consequences.some(({ kind }) => kind === 'traversal'),
    costs: costChanges.length > 0,
  };
  return WRATH_PARTS.filter((part) => has[part]);
}

function collect<Definition extends { readonly id: string }>(
  deities: readonly DeityDefinition[],
  what: string,
  definitionsOf: (deity: DeityDefinition) => readonly Definition[],
): ReadonlyMap<string, OfDeity<Definition>> {
  const all = deities.flatMap((deity) =>
    definitionsOf(deity).map((definition) => ({ deity, definition })),
  );
  assertDistinct(
    all.map(({ definition }) => definition.id),
    what,
  );
  return new Map(all.map((entry) => [entry.definition.id, entry]));
}

function templesOf(deities: readonly DeityDefinition[]): ReadonlyMap<string, DeityDefinition> {
  const all = deities.flatMap((deity) =>
    deity.temple.buildingDefinitionIds.map((id) => [readId(id, 'temple building'), deity] as const),
  );
  assertDistinct(
    all.map(([id]) => id),
    'temple buildings',
  );
  return new Map(all);
}

const effectIdsOf = ({ interventions, wrath }: DeityDefinition): readonly string[] => [
  ...[
    ...interventions.flatMap(({ consequences }) => consequences),
    ...(wrath?.consequences ?? []),
  ].flatMap((consequence) => ('definitionId' in consequence ? [consequence.definitionId] : [])),
  ...(wrath?.enemyEffectIds ?? []),
];

function checkRules({ favor, patronage }: DivineRules): void {
  const minimum = readInteger(favor.minimum, 'minimum favor');
  const maximum = readInteger(favor.maximum, 'maximum favor', minimum + 1);
  readInteger(patronage.initialFavor, 'initial favor', minimum, maximum);
  readInteger(patronage.favorAfterChange, 'favor after a change', minimum, maximum);
  readInteger(patronage.actionCost, 'action cost of choosing a patron', 0);
  checkPlaces(patronage.places, 'choosing a patron');
}

function checkDeity(deity: DeityDefinition, rules: DivineRules, known: KnownContent): void {
  const { id, favorThresholds, wrath } = deity;
  readText(deity.name, `name of ${id}`);
  readText(deity.domain, `domain of ${id}`);
  checkOpportunity(deity.patronOpportunityId, id);

  let previous = rules.favor.minimum;
  for (const threshold of favorThresholds) {
    // Above the one before, so that a threshold means something and none is repeated.
    previous = readInteger(
      threshold.favor,
      `favor threshold of ${id}`,
      previous + 1,
      rules.favor.maximum,
    );
    checkBenefit(threshold, `favor of ${id}`, known);
  }
  checkBenefit(deity.temple.blessing, `temple of ${id}`, known);

  for (const offering of deity.offerings) {
    checkAct(offering, known);
    checkHasPrice(offering, offering.favor);
    checkOutcome(offering.favor, offering.id, known, (favor) =>
      readInteger(favor, `favor of ${offering.id}`),
    );
    checkLimit(offering.limit, offering.id);
  }
  for (const intervention of deity.interventions) checkIntervention(intervention, known);
  if (wrath) checkWrath(wrath, id);
  for (const appeasement of deity.appeasements) checkAppeasement(appeasement, deity, known);
}

function checkIntervention(definition: InterventionDefinition, known: KnownContent): void {
  const { id, favorCost, limit, target, consequences } = definition;
  checkAct(definition, known);
  readInteger(favorCost, `favor cost of ${id}`, 0);
  if (limit) checkLimit(limit, id);
  else if (favorCost === 0) invalid(id, 'an intervention without a favor cost needs a limit');
  readOneOf(target.kind, `target of ${id}`, ['self', 'party', 'character']);
  if (target.kind === 'character' && target.maximumDistance !== null) {
    readInteger(target.maximumDistance, `distance of ${id}`, 0);
  }
  if (consequences.length === 0) invalid(id, 'it does nothing');
  for (const consequence of consequences) checkConsequence(consequence, id);
}

function checkWrath(wrath: WrathDefinition, deityId: DeityId): void {
  const what = `wrath of ${deityId}`;
  readText(wrath.name, `name of the ${what}`);
  const rounds = readInteger(wrath.rounds, `rounds of the ${what}`, 1);
  readOneOf(wrath.whenRepeated, `${what}, when repeated`, ['coexist', 'replace']);
  for (const consequence of wrath.consequences) {
    checkConsequence(consequence, what);
    if ('rounds' in consequence && consequence.rounds > rounds) {
      invalid(what, 'a consequence lasts longer than the wrath');
    }
  }
  const enemyEffectIds = wrath.enemyEffectIds ?? [];
  for (const id of enemyEffectIds) readId(id, `enemy effect of the ${what}`);
  assertDistinct(enemyEffectIds, `enemy effects of the ${what}`);
  checkCostChanges(wrath.costChanges, what);
  if (wrathParts(wrath).length === 0) invalid(what, 'nothing of it lasts');
}

function checkAppeasement(
  appeasement: AppeasementDefinition,
  { id: deityId, wrath }: DeityDefinition,
  known: KnownContent,
): void {
  const { id, name } = appeasement;
  if (!wrath) return invalid(id, `${deityId} has no wrath`);
  const parts = wrathParts(wrath);
  const checkParts = (ends: readonly WrathPart[]): void => {
    if (ends.length === 0) invalid(id, 'it ends nothing');
    assertDistinct(ends, `parts of ${id}`);
    for (const part of ends) readOneOf(part, `part of ${id}`, parts);
  };
  if (appeasement.kind === 'offering') {
    checkAct(appeasement, known);
    checkHasPrice(appeasement, appeasement.ends);
    checkOutcome(appeasement.ends, id, known, checkParts);
    return;
  }
  readOneOf(appeasement.kind, `kind of ${id}`, ['milestone']);
  readDefinitionId(id, 'appeasement id');
  readText(name, `name of ${id}`);
  readId(appeasement.questId, `quest of ${id}`);
  readId(appeasement.milestoneId, `milestone of ${id}`);
  checkParts(appeasement.ends);
}

function checkReward(
  { id, trigger, deityId, favor, opportunityIds }: DivineReward,
  deities: ReadonlyMap<DeityId, DeityDefinition>,
): void {
  if (!deities.has(deityId)) invalid(`reward ${id}`, `"${deityId}" is unknown`);
  if (favor !== undefined) readInteger(favor, `favor of reward ${id}`);
  for (const opportunityId of opportunityIds ?? []) checkOpportunity(opportunityId, id);
  if (trigger.type === 'quest-milestone-reached') {
    readId(trigger.questId, `quest of reward ${id}`);
    readId(trigger.milestoneId, `milestone of reward ${id}`);
    return;
  }
  readOneOf(trigger.type, `trigger of reward ${id}`, ['combat-ended']);
  readOneOf(trigger.outcome, `outcome of reward ${id}`, ['victory', 'defeat', 'withdrawal']);
  if (trigger.cause) parseCause(trigger.cause);
}

function checkAct(
  { id, name, places, actionCost, cost, opportunityId }: DivineAct,
  { items }: KnownContent,
): void {
  readDefinitionId(id, 'divine definition id');
  readText(name, `name of ${id}`);
  checkPlaces(places, id);
  readInteger(actionCost, `action cost of ${id}`, 0);
  readInteger(cost.drachmas ?? 0, `Drachmas of ${id}`, 0);
  for (const item of cost.items) {
    if (item.kind === 'instance') {
      readText(item.instanceId, `item of ${id}`);
      continue;
    }
    getItemDefinition(items, item.itemId);
    readInteger(item.quantity, `quantity of ${id}`, 1);
  }
  checkOpportunity(opportunityId, id);
}

function checkHasPrice({ id, cost }: DivineAct, outcome: DivineOutcome<unknown>): void {
  const { items, drachmas = 0 }: ItemCost = cost;
  if (items.length === 0 && drachmas === 0 && !outcome.check) {
    invalid(id, 'it needs a cost or a check');
  }
}

function checkOutcome<Result>(
  outcome: DivineOutcome<Result>,
  id: string,
  { characters }: KnownContent,
  checkResult: (result: Result) => void,
): void {
  if (!outcome.check) {
    checkResult(outcome.result);
    return;
  }
  const { skillId, attributeId, difficulty, policy } = outcome.check;
  if (!characters.skills.has(skillId)) invalid(`check of ${id}`, `"${skillId}" is unknown`);
  if (attributeId !== undefined) {
    // Rejects unknown attributes.
    checkBenefit(
      { modifiers: [{ target: { type: 'attribute', id: attributeId }, value: 0 }] },
      id,
      { characters },
    );
  }
  parseSkillCheckSpecification({
    checkId: id,
    dice: { count: 1, sides: 20 },
    difficulty,
    modifiers: [],
    policy,
  });
  const results = Object.entries(outcome.results) as [CheckOutcome, Result][];
  if (results.length === 0) invalid(`check of ${id}`, 'no outcome gives anything');
  for (const [checkOutcome, result] of results) {
    readOneOf(checkOutcome, `outcome of ${id}`, supportedOutcomes(policy));
    checkResult(result);
  }
}

function checkLimit({ uses, everyRounds }: DivineLimit, id: string): void {
  readInteger(uses, `uses of ${id}`, 1);
  if (everyRounds !== null) readInteger(everyRounds, `rounds between uses of ${id}`, 1);
}

function checkPlaces(places: readonly string[], what: string): void {
  for (const place of places) readOneOf(place, `place of ${what}`, DIVINE_PLACE_KINDS);
}

function checkOpportunity(id: string | undefined, what: string): void {
  if (id !== undefined) readId(id, `opportunity of ${what}`);
}

function checkConsequence(consequence: DivineConsequence, what: string): void {
  switch (consequence.kind) {
    case 'effect':
      readInteger(consequence.rounds, `rounds of ${what}`, 1);
      readId(consequence.definitionId, `effect of ${what}`);
      return;
    case 'remove-effects':
      readId(consequence.definitionId, `effect of ${what}`);
      return;
    case 'health':
      if (readInteger(consequence.amount, `health of ${what}`) === 0) {
        invalid(what, 'it changes no health');
      }
      return;
    case 'traversal': {
      const { area, effect, rounds } = consequence;
      readInteger(rounds, `rounds of ${what}`, 1);
      parseTraversalEffect(effect);
      if (area.kind === 'tiles') {
        if (area.coordinates.length === 0) invalid(`tiles of ${what}`, 'there are none');
        assertDistinct(
          area.coordinates.map(({ q, r }) => hexKey(hexCoordinate(q, r))),
          `tiles of ${what}`,
        );
        return;
      }
      readOneOf(area.kind, `area of ${what}`, ['around']);
      const minimum = readInteger(area.minimumDistance, `distance of ${what}`, 0);
      readInteger(area.maximumDistance, `distance of ${what}`, minimum);
      if (area.count !== null) readInteger(area.count, `number of tiles of ${what}`, 1);
      return;
    }
    default:
      // The types rule this out, but data files can get here.
      invalid(what, `unknown consequence ${JSON.stringify(consequence satisfies never)}`);
  }
}

function checkBenefit(
  { modifiers = [], costChanges }: DivineBenefit,
  what: string,
  { characters }: Pick<KnownContent, 'characters'>,
): void {
  // Throws for targets that the characters do not know.
  totalModifiers(
    characters,
    modifiers.map((modifier, index) => ({
      ...modifier,
      id: `divine:${index}`,
      source: 'divine-favor',
    })),
  );
  checkCostChanges(costChanges, what);
}

function checkCostChanges(changes: readonly DivineCostChange[] = [], what: string): void {
  for (const { category, percent } of changes) {
    readOneOf(category, `cost of ${what}`, DIVINE_COST_CATEGORIES);
    readInteger(percent, `cost of ${what}`, 1);
  }
}
