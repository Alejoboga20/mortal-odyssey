import { isAttributeId, STATISTIC_IDS } from '../characters/index.js';
import type { SessionRules } from '../session/index.js';
import { parseSkillCheckSpecification, supportedOutcomes } from '../skill-checks/index.js';
import {
  EFFECT_CATEGORIES,
  EFFECT_MODIFIER_SOURCES,
  RECOVERY_PATIENTS,
  type EffectDefinition,
  type EffectDefinitionId,
  type EffectModifier,
  type EffectsConditionPolicy,
  type EffectsDefinitions,
  type EffectStacking,
  type FatigueRules,
  type LostCondition,
  type RecoveryProcedure,
  type RecoveryResult,
} from './definitions.js';

/** Definitions that were checked together. Never saved. */
export interface EffectsRules {
  readonly effects: ReadonlyMap<EffectDefinitionId, EffectDefinition>;
  readonly procedures: ReadonlyMap<string, RecoveryProcedure>;
  readonly conditions: EffectsConditionPolicy;
  readonly fatigue: FatigueRules;
}

type Catalogs = Pick<SessionRules, 'characters' | 'items'>;

/**
 * Leaves room for a prefix and numbers in the identifiers of modifiers, which have 100 characters at
 * most.
 */
const DEFINITION_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,59}$/;
/** Technical limits that keep every product within the numbers of the contracts. Not balance. */
const MAX_AMOUNT = 10_000;
const MAX_STACKS = 100;
const MAX_ROUNDS = 1_000_000;
const LOST: readonly LostCondition[] = ['downed', 'incapacitated'];

/**
 * Checks definitions, also against the characters and items that they refer to. Lists of several
 * systems can be joined before: there is one catalog of effects.
 *
 * @throws RangeError or TypeError when a definition is invalid, repeated or refers to a missing one.
 */
export function createEffectsRules(
  { effects, procedures, conditions, fatigue }: EffectsDefinitions,
  catalogs: Catalogs,
): EffectsRules {
  const rules: EffectsRules = {
    effects: byId(effects, 'effect'),
    procedures: byId(procedures, 'procedure'),
    conditions,
    fatigue,
  };
  for (const effect of effects) checkEffect(effect, catalogs);
  checkConditions(conditions);
  checkFatigue(fatigue, catalogs);
  for (const procedure of procedures) checkProcedure(procedure, rules, catalogs);
  return rules;
}

/** Internal. @throws RangeError when the content has no such effect. */
export function effectDefinition(rules: EffectsRules, id: EffectDefinitionId): EffectDefinition {
  const definition = rules.effects.get(id);
  if (!definition) throw new RangeError(`Unknown effect "${id}"`);
  return definition;
}

function checkEffect(effect: EffectDefinition, catalogs: Catalogs): void {
  const what = `effect "${effect.id}"`;
  const { subjects, durations, tick, treatment, modifiers = [] } = effect;
  oneOf(effect.category, EFFECT_CATEGORIES, `category of ${what}`);
  oneOf(effect.source, EFFECT_MODIFIER_SOURCES, `source of ${what}`);
  oneOf(effect.removal, ['anyone', 'cause-system'], `removal of ${what}`);
  someOf(subjects, ['character', 'enemy'], `subjects of ${what}`);
  someOf(durations, ['world', 'combat', 'until-removed'], `durations of ${what}`);
  checkStacking(effect.stacking, what);
  checkModifiers(modifiers, what, catalogs);
  if (tick) {
    amount(tick.amount, `tick of ${what}`);
    oneOf(tick.at, ['round', 'turn-start', 'turn-end'], `time of the tick of ${what}`);
  }
  if (treatment) {
    integer(treatment.rest, 0, MAX_AMOUNT, `rest for ${what}`);
    integer(treatment.care, 0, MAX_AMOUNT, `care for ${what}`);
    if (treatment.rest + treatment.care === 0) invalid(`treatment of ${what}: it needs nothing`);
  }
}

function checkStacking(stacking: EffectStacking, what: string): void {
  oneOf(
    stacking.kind,
    ['unique', 'refresh', 'stacks', 'independent', 'replace'],
    `stacking of ${what}`,
  );
  if (stacking.kind === 'refresh' || stacking.kind === 'stacks') {
    oneOf(stacking.refresh, ['longest', 'latest'], `refresh of ${what}`);
  }
  if (stacking.kind === 'stacks') integer(stacking.maximum, 1, MAX_STACKS, `stacks of ${what}`);
  if (stacking.kind === 'replace') {
    identifier(stacking.family, `family of ${what}`);
    integer(stacking.rank, 0, MAX_AMOUNT, `rank of ${what}`);
  }
}

function checkConditions(policy: EffectsConditionPolicy): void {
  const { zeroHealth, rescueRounds, afterCombat, healingRevives } = policy;
  for (const context of ['exploration', 'combat'] as const) {
    oneOf(zeroHealth[context], LOST, `condition at 0 health in ${context}`);
    roundsOrNull(rescueRounds[context], `rescue rounds in ${context}`);
  }
  oneOf(afterCombat, LOST, 'condition after combat');
  for (const condition of healingRevives) oneOf(condition, LOST, 'condition that healing ends');
}

function checkFatigue({ maximum, stages }: FatigueRules, catalogs: Catalogs): void {
  integer(maximum, 1, MAX_AMOUNT, 'maximum fatigue');
  let lowest = 1;
  for (const { from, modifiers = [] } of stages) {
    lowest = integer(from, lowest, maximum, 'start of a stage of fatigue') + 1;
    checkModifiers(modifiers, 'fatigue', catalogs);
  }
}

function checkProcedure(
  procedure: RecoveryProcedure,
  rules: EffectsRules,
  catalogs: Catalogs,
): void {
  const what = `procedure "${procedure.id}"`;
  const { patients, performer, professionIds, facilityId, cost, check, results } = procedure;
  someOf(patients, RECOVERY_PATIENTS, `patients of ${what}`);
  oneOf(performer, ['self', 'other', 'anyone', 'facility'], `performer of ${what}`);
  if (professionIds) {
    if (professionIds.length === 0) invalid(`professions of ${what}`);
    for (const id of professionIds) profession(id, what, catalogs);
  }
  if (facilityId !== null) identifier(facilityId, `facility of ${what}`);
  if (performer === 'facility' && (facilityId === null || check || professionIds)) {
    invalid(`${what}: a facility helps by itself, without a check or a profession`);
  }
  integer(procedure.actionPoints, 0, MAX_AMOUNT, `action points of ${what}`);
  roundsOrNull(procedure.everyRounds, `rounds between uses of ${what}`);
  if (cost) {
    oneOf(cost.source, ['inventory', 'storage'], `source of the cost of ${what}`);
    integer(cost.drachmas ?? 0, 0, MAX_ROUNDS, `Drachmas of ${what}`);
    for (const item of cost.items) {
      // An instance has an identifier of its own, which content cannot know.
      if (item.kind !== 'stack' || !catalogs.items.items.has(item.itemId)) {
        invalid(`cost of ${what}: it needs known items in stacks`);
      }
      integer(item.quantity, 1, MAX_ROUNDS, `quantity in the cost of ${what}`);
    }
  }
  if (check) {
    if (!catalogs.characters.skills.has(check.skillId)) invalid(`skill of ${what}`);
    if (check.attributeId !== undefined && !isAttributeId(check.attributeId)) {
      invalid(`attribute of ${what}`);
    }
    for (const [id, value] of Object.entries(check.professionModifiers ?? {})) {
      profession(id, what, catalogs);
      amount(value, `modifier of ${id} in ${what}`);
    }
    parseSkillCheckSpecification({
      checkId: procedure.id,
      dice: { count: 1, sides: 20 },
      difficulty: check.difficulty,
      modifiers: [],
      policy: check.policy,
    });
  }
  const expected: readonly string[] = check ? supportedOutcomes(check.policy) : ['success'];
  const given = Object.entries(results);
  if (given.length !== expected.length || given.some(([outcome]) => !expected.includes(outcome))) {
    invalid(`results of ${what}: expected ${expected.join(', ')}`);
  }
  for (const [outcome, result] of given) {
    checkResult(result, procedure, `result "${outcome}" of ${what}`, rules);
  }
}

function checkResult(
  { condition, health, fatigue, treats, applies = [] }: RecoveryResult,
  { patients }: RecoveryProcedure,
  what: string,
  rules: EffectsRules,
): void {
  if (health !== undefined) integer(health, 1, MAX_AMOUNT, `health of ${what}`);
  if (fatigue !== undefined) amount(fatigue, `fatigue of ${what}`);
  if (condition !== undefined) {
    oneOf(condition, ['able', 'stabilized'], `condition of ${what}`);
    if (condition === 'able' && health === undefined) invalid(`${what}: "able" needs health`);
    const isForDowned = patients.every((patient) => patient === 'downed');
    if (condition === 'stabilized' && (health !== undefined || !isForDowned)) {
      invalid(`${what}: "stabilized" is for the downed, and without health`);
    }
  }
  if (treats) {
    someOf(treats.categories, EFFECT_CATEGORIES, `categories of ${what}`);
    oneOf(treats.scope, ['all', 'chosen'], `scope of ${what}`);
    const rest = integer(treats.rest ?? 0, 0, MAX_AMOUNT, `rest of ${what}`);
    const care = integer(treats.care ?? 0, 0, MAX_AMOUNT, `care of ${what}`);
    if (rest + care === 0) invalid(`treatment of ${what}: it does nothing`);
  }
  for (const { definitionId, rounds } of applies) {
    const { subjects, durations } = effectDefinition(rules, definitionId);
    roundsOrNull(rounds, `rounds of "${definitionId}" of ${what}`);
    if (
      !subjects.includes('character') ||
      !durations.includes(rounds ? 'world' : 'until-removed')
    ) {
      invalid(`${what}: "${definitionId}" cannot be applied like this`);
    }
  }
}

function checkModifiers(
  modifiers: readonly EffectModifier[],
  what: string,
  { characters }: Catalogs,
): void {
  for (const { target, value } of modifiers) {
    amount(value, `modifier of ${what}`);
    const isKnown =
      target.type === 'skill'
        ? characters.skills.has(target.id)
        : target.type === 'attribute'
          ? isAttributeId(target.id)
          : STATISTIC_IDS.includes(target.id);
    if (!isKnown) invalid(`modifier of ${what}: unknown ${target.type} "${target.id}"`);
  }
}

function byId<T extends { readonly id: string; readonly name: string }>(
  definitions: readonly T[],
  what: string,
): ReadonlyMap<string, T> {
  const result = new Map<string, T>();
  for (const definition of definitions) {
    const id = identifier(definition.id, `${what} identifier`);
    if (result.has(id)) invalid(`${what} "${id}" is repeated`);
    if (typeof definition.name !== 'string' || definition.name.trim() === '') {
      invalid(`name of ${what} "${id}"`);
    }
    result.set(id, definition);
  }
  return result;
}

function profession(id: string, what: string, { characters }: Catalogs): void {
  if (!characters.professions.has(id)) invalid(`${what}: unknown profession "${id}"`);
}

function identifier(value: string, what: string): string {
  return typeof value === 'string' && DEFINITION_ID.test(value) ? value : invalid(what);
}

function integer(value: number, minimum: number, maximum: number, what: string): number {
  return Number.isInteger(value) && value >= minimum && value <= maximum ? value : invalid(what);
}

function amount(value: number, what: string): void {
  integer(value, -MAX_AMOUNT, MAX_AMOUNT, what);
  if (value === 0) invalid(`${what}: it changes nothing`);
}

function roundsOrNull(value: number | null, what: string): void {
  if (value !== null) integer(value, 1, MAX_ROUNDS, what);
}

function oneOf<T extends string>(value: T, options: readonly T[], what: string): void {
  if (!options.includes(value)) invalid(what);
}

function someOf<T extends string>(values: readonly T[], options: readonly T[], what: string): void {
  if (values.length === 0 || new Set(values).size !== values.length) invalid(what);
  for (const value of values) oneOf(value, options, what);
}

function invalid(what: string): never {
  throw new RangeError(`Invalid effects content: ${what}`);
}
