import { checkedAttributeValues, isAttributeId, ATTRIBUTE_IDS } from './attributes.js';
import {
  STATISTIC_IDS,
  type CharacterDefinitions,
  type CharacterRules,
  type LevelDefinition,
  type ProfessionDefinition,
  type ProfessionId,
  type SkillDefinition,
  type SkillId,
  type TechniqueDefinition,
  type TechniqueId,
} from './definitions.js';
import { CharacterError } from './errors.js';
import { checkedIdentifier, checkedInteger, checkedText } from './validation.js';

/**
 * Definitions that were checked together. Every operation on characters receives one. It holds Maps
 * and is never saved: store the version of the content instead.
 */
export interface CharacterCatalog {
  readonly rules: CharacterRules;
  readonly skills: ReadonlyMap<SkillId, SkillDefinition>;
  readonly techniques: ReadonlyMap<TechniqueId, TechniqueDefinition>;
  readonly professions: ReadonlyMap<ProfessionId, ProfessionDefinition>;
}

/** @throws CharacterError when a definition is invalid, duplicated or refers to a missing one. */
export function createCharacterCatalog(definitions: CharacterDefinitions): CharacterCatalog {
  const { rules } = definitions;
  checkRules(rules);
  const catalog: CharacterCatalog = {
    rules,
    skills: byId(definitions.skills, 'skill'),
    techniques: byId(definitions.techniques, 'technique'),
    professions: byId(definitions.professions, 'profession'),
  };
  for (const skill of catalog.skills.values()) {
    if (!isAttributeId(skill.attributeId)) {
      throw invalid(`skill ${skill.id} has the unknown attribute ${String(skill.attributeId)}`);
    }
  }
  for (const technique of catalog.techniques.values()) {
    checkedInteger(technique.minimumLevel, `minimum level of technique ${technique.id}`, 1);
  }
  for (const profession of catalog.professions.values()) checkProfession(catalog, profession);
  return catalog;
}

/** @throws CharacterError when the profession does not exist. */
export function getProfession(catalog: CharacterCatalog, id: ProfessionId): ProfessionDefinition {
  const profession = catalog.professions.get(id);
  if (!profession) {
    throw new CharacterError('unknown-profession', `Unknown profession ${JSON.stringify(id)}`);
  }
  return profession;
}

/** @throws CharacterError when the skill does not exist. */
export function getSkill(catalog: CharacterCatalog, id: SkillId): SkillDefinition {
  const skill = catalog.skills.get(id);
  if (!skill) throw new CharacterError('unknown-skill', `Unknown skill ${JSON.stringify(id)}`);
  return skill;
}

/** @throws CharacterError when the rules have no such level. */
export function getLevel(catalog: CharacterCatalog, level: number): LevelDefinition {
  const definition = catalog.rules.levels[level - 1];
  if (!definition) {
    throw new CharacterError(
      'invalid-value',
      `Invalid level ${String(level)}: expected an integer from 1 to ${catalog.rules.levels.length}`,
    );
  }
  return definition;
}

/** The levels a character has gone through, including level 1. */
export function levelsUpTo(catalog: CharacterCatalog, level: number): readonly LevelDefinition[] {
  return catalog.rules.levels.slice(0, level);
}

function byId<T extends { readonly id: string; readonly name: string }>(
  definitions: readonly T[],
  what: string,
): ReadonlyMap<string, T> {
  const result = new Map<string, T>();
  for (const definition of definitions) {
    const id = checkedIdentifier(definition.id, what);
    checkedText(definition.name, `name of ${what} ${id}`);
    if (result.has(id)) throw invalid(`duplicate ${what} ${id}`);
    result.set(id, definition);
  }
  return result;
}

function checkRules(rules: CharacterRules): void {
  checkedInteger(rules.attributeMinimum, 'attribute minimum', 0);
  checkedInteger(rules.attributeModifier.neutralScore, 'neutral score');
  checkedInteger(rules.attributeModifier.scoresPerStep, 'scores per step', 1);

  for (const id of STATISTIC_IDS) {
    const formula = rules.statistics[id];
    if (!formula) throw invalid(`there is no formula for ${id}`);
    checkedInteger(formula.base, `base of ${id}`);
    checkedAttributeValues(formula.attributeFactors ?? {}, `factors of ${id}`);
    if (formula.minimum !== undefined) checkedInteger(formula.minimum, `minimum of ${id}`);
  }
  if ((rules.statistics.maximumHealth.minimum ?? 0) < 1) {
    throw invalid('maximumHealth needs a minimum of 1 or more');
  }

  if (rules.levels.length === 0) throw invalid('there are no levels');
  let previous: LevelDefinition | undefined;
  for (const [index, level] of rules.levels.entries()) {
    const what = `of level ${index + 1}`;
    checkedInteger(level.attributePoints, `attribute points ${what}`, 0);
    checkedInteger(level.skillPoints, `skill points ${what}`, 0);
    // A lower maximum would make characters invalid by levelling up.
    checkedInteger(
      level.attributeMaximum,
      `attribute maximum ${what}`,
      previous?.attributeMaximum ?? rules.attributeMinimum,
    );
    checkedInteger(level.skillMaximum, `skill maximum ${what}`, previous?.skillMaximum ?? 0);
    checkStatisticBonuses(level.statisticBonuses, what);
    previous = level;
  }
}

function checkProfession(catalog: CharacterCatalog, profession: ProfessionDefinition): void {
  const { attributeMinimum } = catalog.rules;
  const { attributeMaximum, skillMaximum } = getLevel(catalog, 1);
  const what = `of profession ${profession.id}`;
  checkedText(profession.description, `description ${what}`);

  for (const id of ATTRIBUTE_IDS) {
    const score = checkedInteger(profession.baseAttributes[id], `${id} ${what}`, attributeMinimum);
    if (score > attributeMaximum) throw invalid(`${id} ${what} exceeds ${attributeMaximum}`);
  }
  for (const [id, value] of Object.entries(profession.startingSkills)) {
    getSkill(catalog, id);
    checkedInteger(value, `${id} ${what}`, 0);
    if (value > skillMaximum) throw invalid(`${id} ${what} exceeds ${skillMaximum}`);
  }
  for (const id of profession.affinities.skillIds) getSkill(catalog, id);
  for (const id of profession.affinities.attributeIds) {
    if (!isAttributeId(id)) throw invalid(`unknown attribute ${String(id)} ${what}`);
  }
  for (const id of profession.techniqueIds) {
    if (!catalog.techniques.has(id)) {
      throw new CharacterError('unknown-technique', `Unknown technique ${id} ${what}`);
    }
  }
  if (new Set(profession.techniqueIds).size !== profession.techniqueIds.length) {
    throw invalid(`duplicate technique ${what}`);
  }
  checkStatisticBonuses(profession.statisticBonuses, what);
}

function checkStatisticBonuses(
  bonuses: ProfessionDefinition['statisticBonuses'],
  what: string,
): void {
  for (const [id, value] of Object.entries(bonuses ?? {})) {
    if (!(STATISTIC_IDS as readonly string[]).includes(id)) {
      throw invalid(`unknown statistic ${id} ${what}`);
    }
    checkedInteger(value, `${id} bonus ${what}`);
  }
}

function invalid(reason: string): CharacterError {
  return new CharacterError('invalid-definition', `Invalid character definitions: ${reason}`);
}
